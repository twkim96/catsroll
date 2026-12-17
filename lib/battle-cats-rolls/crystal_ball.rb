# frozen_string_literal: true

require_relative 'cat'

module BattleCatsRolls
  class CrystalBall < Struct.new(:data, :lang)
    EventsPerPage = 100
    WaitingGacha = 1082

    def self.from_cats_builder_and_events cats_builder, events, lang
      gacha_with_series_id = attach_gacha_series_id(
        cats_builder.gacha, cats_builder.provider.gacha_option)
      gacha_with_name = fetch_gacha_names(
        cats_builder.preserved_gacha, gacha_with_series_id, lang)
      gacha_with_event = guess_gacha_events(gacha_with_name, events.gacha)

      new({
        'cats' => cats_builder.cats,
        'gacha' => gacha_with_event,
        'banners' => set_banners_with_last_event(
          gacha_with_series_id, events.gacha),
        'events' => events.gacha
      }, lang)
    end

    def self.load dir, lang
      require 'yaml'

      new(
        YAML.safe_load_file(
          "#{dir}/bc-#{lang}.yaml", permitted_classes: [Date]),
        lang
      ).noramlize_end_date_by_series_id!
    end

    def self.deep_freeze data
      case data.freeze
      when Hash
        data.each do |key, value|
          deep_freeze(key)
          deep_freeze(value)
        end
      when Array
        data.each(&method(__method__))
      end
    end

    def self.attach_gacha_series_id gacha, gacha_option
      require_relative 'tsv_reader'
      option = TsvReader.new(gacha_option).gacha_option.slice(*gacha.keys)
      gacha.merge(option){ |_, a, b| a.merge(b) }
    end

    def self.fetch_gacha_names preserved_gacha, gacha, lang
      require_relative 'nyanko_auth'
      require 'cgi'

      gacha.to_h do |gacha_id, gacha_data|
        gacha_name =
          if name = preserved_gacha.dig(gacha_id, 'name')
            name
          else
            prefix = "/#{lang}" if lang != 'jp'
            url = sprintf(
              'https://ponosgames.com/information/appli/battlecats/gacha' \
                "/rare#{prefix}/R%03d.html", gacha_id)
            puts "Fetching #{url}"
            page = NyankoAuth.get(url)
            name = page[%r{(?<=<h2>).+(?=</h2>)}]&.gsub(/<[^>]+>/, '')

            CGI.unescape_html(name) if name
          end

        if gacha_name && !gacha_name.empty?
          [gacha_id, gacha_data.merge({'name' => gacha_name})]
        else
          [gacha_id, gacha_data]
        end
      end
    end

    def self.guess_gacha_events gacha, events
      # Can we have transform_values and also know key at the same time?
      gacha.to_h do |gacha_id, gacha_data|
        event_id, similarity =
          find_or_most_similar(events, gacha_id, gacha_data, gacha)
        if event_id && similarity != 0
          # similarity == nil goes here, too, meaning exact match
          gacha_event_data = {
            'event' => event_id, 'similarity' => similarity
          }.compact

          [gacha_id, gacha_data.merge(gacha_event_data)]
        else # Nothing we know about the gacha, ignore
          [gacha_id, gacha_data]
        end
      end
    end

    def self.find_or_most_similar events, gacha_id, gacha_data, gacha
      events.find do |event_id, event|
        event['id'] == gacha_id and return event_id
      end

      events_series = events.select do |event_id, event|
        gacha_data['series_id'] == gacha.dig(event['id'], 'series_id')
      end

      # Look for the same series first
      find_most_similar(events_series, gacha_data, gacha) ||
        find_most_similar(events, gacha_data, gacha)
    end

    def self.find_most_similar events, gacha_data, gacha
      events.map.with_index do |(event_id, event), index|
        gacha_cats = gacha_data['cats']
        event_cats = gacha.dig(event['id'], 'cats')

        if event_cats.nil? # New event no app data yet
          next {'event_id' => event_id, 'index' => index, 'similarity' => 0}
        end

        intersection = gacha_cats & event_cats
        union = gacha_cats | event_cats
        similarity = intersection.size.to_f / union.size

        # We deliberately make rounding error here by rounding it first,
        # sort later, so we lose accuracy. This is done because if we are
        # more accurate here, it'll usually pick a more up-to-date gacha,
        # which is fine by itself but it usually also shows a cat that
        # does not exist in the gacha we're looking at here, which is
        # misleading even when it's more accurate in terms of contents.
        # By slightly losing accuracy, it'll pick a gacha which is older
        # and can avoid showing a cat doesn't exist for this gacha.
        similarity_in_percentage = (similarity * 100).round

        # Consider this the first perfect match
        return event_id if similarity_in_percentage == 100

        event.merge(
          'event_id' => event_id, 'index' => index,
          'similarity' => similarity_in_percentage)
      end.min do |a, b|
        # Stable reverse sort
        case result = b['similarity'] <=> a['similarity']
        when 0
          # Reverse it because we want the highest similarity and the first
          a['index'] <=> b['index']
        else
          result
        end
      end&.values_at('event_id', 'similarity')
    end

    def self.set_banners_with_last_event gacha, events
      events.group_by do |event_id, event_data|
        gacha.dig(event_data['id'], 'series_id')
      end.transform_values do |grouped_events|
        {'event' => grouped_events.last.first}
      end.sort.to_h
    end

    def self.predefined_rates
      @predefined_rates ||= {
        'predicted' => {name: 'Predicted'},
        'regular' => {name: 'Regular', rate: [6970, 2500, 500]},
        'no_legend' => {name: 'Regular without legend',
          rate: [7000, 2500, 500]},
        'uberfest_legend' => {name: 'Uberfest / Epicfest',
          rate: [6470, 2600, 900]},
        'uberfest' => {name: 'Uberfest / Epicfest without legend',
          rate: [6500, 2600, 900]},
        'superfest_legend' => {name: 'Superfest',
          rate: [6470, 2500, 1000]},
        'superfest' => {name: 'Superfest without legend',
          rate: [6500, 2500, 1000]},
        'dynastyfest' => {name: 'Dynasty Fest', rate: [6770, 2500, 700]},
        'royalfest' => {name: 'Royalfest', rate: [6940, 2500, 500]},
        'dl_special' => {name: 'DL Special', rate: [6930, 2500, 500]},
        'platinum' => {name: 'Platinum', rate: [0, 0, 10000]},
        'legend' => {name: 'Legend', rate: [0, 0, 9500]},
        '' => {name: 'Customize...'}
      }
    end

    def self.group_by_rarity cats
      cats.group_by do |id, data|
        data['rarity']
      end.sort.to_h.transform_values(&:to_h)
    end

    def inspect
      "#<#{self.class} cat=#{cats.dig(1, 'name', 0).inspect}>"
    end

    def cats_by_rarity
      @cats_by_rarity ||= self.class.group_by_rarity(cats)
    end

    def cats
      data['cats']
    end

    def gacha
      data['gacha']
    end

    def banners
      data['banners']
    end

    def events
      data['events']
    end

    def events_paged page, all=events_filtered
      offset = EventsPerPage * page
      size = all.size

      all[
        -[offset, size].min,
        [EventsPerPage, size - (offset - EventsPerPage)].min
      ].to_h
    end

    def events_filtered banner=nil
      if banner
        events.select do |event_id, event_data|
          gacha.dig(event_data['id'], 'series_id') == banner
        end.to_a
      else
        @events_filtered ||= events.to_a
      end
    end

    def each_gacha_pool name_index, pool: gacha, banner: nil
      ubers = cats_by_rarity[Cat::Uber].keys
      legends = cats_by_rarity[Cat::Legend].keys

      pool.reverse_each do |gacha_id, gacha_data|
        event_name = events.dig(gacha_data['event'], 'name')
        gacha_name = gacha_data['name']
        name = if banner.nil? && (event_name || gacha_name)
          "#{gacha_name} - #{event_name}".
            gsub(/^ -|- $/, '') # Same as strip('- ') in Ruby 4
        else
          event_name
        end

        title =
          if similarity = gacha_data['similarity']
            "(#{similarity}%) #{name}"
          else
            name ||
              hint_gacha_name(name_index, gacha_data['cats'], ubers, legends)
          end

        yield(gacha_id, "#{gacha_id}: #{title}")
      end
    end

    def hint_gacha_name name_index, cat_ids, ubers, legends
      prefix_id =
        cat_ids.find(&legends.method(:member?)) ||
        cat_ids.find(&ubers.method(:member?))

      suffix_id =
        cat_ids.reverse_each.find(&ubers.method(:member?))

      prefix_cat = cats[prefix_id]
      suffix_cat = cats[suffix_id] if prefix_id != suffix_id

      prefix = Cat.new(info: prefix_cat).pick_name(name_index) if prefix_cat
      suffix = Cat.new(info: suffix_cat).pick_name(name_index) if suffix_cat

      hint = [*prefix, *suffix].join(', ')

      "(?) #{hint}"
    end

    def preserve_gacha_names preserved_gacha, preserved_gacha_path
      require 'fileutils'
      require 'yaml'

      gacha.each do |gacha_id, gacha_data|
        # name=nil to indicate it's waiting to be available
        # name='' to indicate we agree it's never going to be available
        name = gacha_data['name']
        name ||= '' if gacha_id < WaitingGacha
        (preserved_gacha[gacha_id] ||= {})['name'] ||= name
      end

      FileUtils.mkdir_p(File.dirname(preserved_gacha_path))
      File.write(preserved_gacha_path, dump_yaml(preserved_gacha))
    end

    def guess_gacha_names!
      series_to_gacha = Hash.new{ |h, k| h[k] = [] }

      gacha.reverse_each do |gacha_id, gacha_data|
        missing = series_to_gacha[gacha_data['series_id']]

        if name = gacha_data['name']
          if missing.any?
            missing.each do |data|
              data['name'] = name
              # Re-order to be consistent with other non-gussed names
              %w[event similarity].each do |key|
                data[key] = data.delete(key) if data.key?(key)
              end
            end
            missing.clear
          end
        else
          missing << gacha_data
        end
      end
    end

    def dump dir
      require 'fileutils'
      require 'yaml'

      FileUtils.mkdir_p(dir)
      File.write("#{dir}/bc-#{lang}.yaml", dump_yaml)
    end

    def dump_yaml contents=data
      visitor = Psych::Visitors::YAMLTree.create
      visitor << contents
      visitor.tree.grep(Psych::Nodes::Sequence).each do |seq|
        seq.style = Psych::Nodes::Sequence::FLOW
      end

      visitor.tree.yaml(nil, line_width: -1)
    end

    def noramlize_end_date_by_series_id!
      series_id_to_event = {}

      events.each_value do |event|
        series_id = gacha.dig(event['id'], 'series_id')

        if earlier_event = series_id_to_event[series_id]
          if event['start_on'] < earlier_event['end_on']
            earlier_event['end_on'] = event['start_on']
          end
        end

        series_id_to_event[series_id] = event
      end

      self.class.deep_freeze(data)
      self
    end
  end
end
