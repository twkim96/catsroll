# frozen_string_literal: true

require 'fileutils'
require 'yaml'

require_relative 'root'
require_relative 'nyanko_auth'
require_relative 'aws_cf'

module BattleCatsRolls
  class Runner < Struct.new(:lang, :version, :apk_id, :lang_under_en)
    VersionNotFound = Class.new(RuntimeError)
    DateNotFound = Class.new(RuntimeError)
    PackNotFound = Class.new(RuntimeError)
    EventsBuildingErrors = [Date::Error, DateNotFound].freeze
    EventsNetworkErrors = [
      Errno::EACCES, Errno::ECONNRESET,
      SocketError, OpenSSL::SSL::SSLError
    ].freeze

    def self.en
      @en ||= [
        'en',
        '16.0.0',
        'jp.co.ponos.battlecatsen'
      ]
    end

    def self.tw
      @tw ||= [
        'tw',
        '16.0.0',
        'jp.co.ponos.battlecatstw'
      ]
    end

    def self.jp
      @jp ||= [
        'jp',
        '16.1.0',
        'jp.co.ponos.battlecats'
      ]
    end

    def self.kr
      @kr ||= [
        'kr',
        '16.0.0',
        'jp.co.ponos.battlecatskr'
      ]
    end

    def self.locale lang
      if LangUnderEN.member?(lang)
        [*public_send('en'), lang]
      else
        public_send(lang || 'en')
      end
    end

    def self.build lang=nil
      require 'socket'

      runner = new(*locale(lang))

      runner.write_events
      runner.write_data
    end

    def self.build_sitemap balls
      File.open("#{Root}/extract/asset/sitemap.xml", 'w') do |xml|
        xml.write(<<~XML)
          <?xml version="1.0" encoding="UTF-8"?>
          <urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
            <url><loc>https://#{CanonicalWeb}/help</loc></url>
            <url><loc>https://#{CanonicalWeb}/logs</loc></url>
        XML

        cat_uri = "https://#{CanonicalWeb}/cats"
        balls.each do |ball|
          lang = "?lang=#{ball.lang}" if ball.lang != 'en'

          xml.puts("  <url><loc>#{cat_uri}#{lang}</loc></url>")
          ball.cats.each_key do |id|
            xml.puts(
              "  <url><loc>#{cat_uri}/#{id}#{lang}</loc></url>")
          end
        end

        xml.puts('</urlset>')
      end
    end

    def self.extract lang=nil, dir=nil
      new(*locale(lang)).extract(dir)
    end

    def self.list lang=nil, dir=nil
      new(*locale(lang)).list(dir)
    end

    def self.favicon lang=nil
      new(*locale(lang)).favicon
    end

    def extract dir=nil
      require_relative 'pack_reader'

      each_list(dir) do |file|
        reader = PackReader.new(lang, file)

        dir = "#{extract_path}/#{reader.name}.pack"
        FileUtils.mkdir_p(dir)

        puts "Extracting #{reader.pack_path}"

        reader.each do |filename, data|
          File.binwrite("#{dir}/#{filename}", data.call)
        end
      end
    end

    def list dir=nil
      require_relative 'unpacker'

      unpacker = Unpacker.for_list

      each_list(dir) do |file|
        puts "#{file}:"
        puts unpacker.decrypt(File.binread(file))
        puts '---'
      end
    end

    def favicon
      require_relative 'pack_reader'

      reader = PackReader.new(lang, "#{app_data_path}/ImageLocal.list")

      dir = "#{extract_path}/#{reader.name}.pack"
      asset = 'lib/battle-cats-rolls/asset/image'
      FileUtils.mkdir_p(dir)
      FileUtils.mkdir_p(asset)

      puts "Extracting #{reader.pack_path}"

      mapicon, data = reader.find do |filename, _|
        filename == 'mapicon.png'
      end

      path = "#{dir}/#{mapicon}"

      File.binwrite(path, data.call)

      puts "Cropping #{path}"

      # Install ImageMagick for this
      system('convert', '-crop', '60x60+60+0', path, "#{asset}/treasure.png")

      cats = "#{asset}/cats.png"
      system('convert', '-crop', '60x60+120+0', path, cats)
      system('convert', '-resize', '50x50', cats, cats)
      system('convert', '-border', '5', '-bordercolor', 'none', cats, cats)

      help = "#{asset}/help.png"
      system('convert', '-crop', '60x60+180+0', path, help)
      system('convert', '-resize', '46x46', help, help)
      system('convert', '-border', '7', '-bordercolor', 'none', help, help)

      logs = "#{asset}/logs.png"
      system('convert', '-crop', '60x60+240+0', path, logs)
      system('convert', '-resize', '44x44', logs, logs)
      system('convert', '-border', '8', '-bordercolor', 'none', logs, logs)

      seek = "#{asset}/seek.png"
      system('convert', '-crop', '60x60+300+0', path, seek)
      system('convert', '-resize', '46x46', seek, seek)
      system('convert', '-border', '7', '-bordercolor', 'none', seek, seek)
    end

    def write_events
      write_tsv('gatya.tsv', 'events') do |reader|
        last_date(reader.gacha.reject{ |_, data| data['platinum'] })
      end
    end

    def write_tsv file, dir=File.basename(file, '.*')
      puts "Downloading #{file}..."

      require_relative 'tsv_reader'

      tsv = NyankoAuth.get(
        "https://#{CanonicalSeek}/seek/#{lang}/#{file}")
        # "http://localhost:8080/seek/#{lang}/#{file}") # rubocop:disable Layout/CommentIndentation
      reader = TsvReader.new(tsv)

      file_name = yield(reader)
      dir_path = data_path(dir)

      FileUtils.mkdir_p(dir_path)
      File.write("#{dir_path}/#{file_name}.tsv", reader.tsv)
    end

    def write_data
      require_relative 'events_reader'
      require_relative 'crystal_ball'
      require_relative 'trim_name'

      if provider
        events = EventsReader.read(event_path, lang_under_en)
        ball = CrystalBall.from_cats_builder_and_events(
          cats_builder, events, lang_output)

        puts 'Writing data...'

        ball.preserve_gacha_names(preserved_gacha, preserved_gacha_path)
        ball.guess_gacha_names!

        TrimName.new(ball).trim!

        ball.dump("#{Root}/build")
        ball
      end
    end

    def cats_builder
      require_relative 'cats_builder'

      CatsBuilder.new(provider, preserved_gacha)
    end

    def preserved_gacha
      @preserved_gacha ||=
        if File.exist?(preserved_gacha_path)
          YAML.safe_load_file(preserved_gacha_path)
        else
          {}
        end
    end

    def preserved_server_file_version
      @preserved_server_file_version ||=
        if File.exist?(preserved_server_file_version_path)
          YAML.safe_load_file(preserved_server_file_version_path)
        else
          {}
        end
    end

    def provider
      @provider ||=
        if File.exist?(apk_path) || download_apk
          load_pack_from_apk
        else
          puts "! Cannot find '#{version}' for #{lang}"
        end
    end

    def load_extract
      puts 'Loading from extract...'

      require_relative 'extract_provider'

      ExtractProvider.new(extract_path)
    end

    def load_pack
      puts 'Loading from pack...'

      require_relative 'pack_provider'

      PackProvider.new(lang, lang_under_en, app_data_path)
    end

    def load_pack_from_apk
      return unless write_pack

      download_server_pack
      pack = load_pack
      write_extract_asset(pack)

      pack
    end

    def download_server_pack
      # We download only once for all languages
      Dir["#{app_data_path}/download#{lang_under_en}_*.tsv"].each do |tsv|
        packs = File.read(tsv).
          scan(%r{
            \b\w*
            (?:ImageDataServer|UnitServer)
            (?:_\d+_\d+_#{lang_under_en || lang})?
            (?=\.pack\b)
          }x).uniq.reject{ File.exist?("#{app_data_path}/#{_1}.pack") }

        next if packs.empty?

        wget_server_zip(tsv, packs).each do |filename|
          files = packs.product(['.list', '.pack']).map(&:join)
          zip_path = "#{app_data_path}/#{filename}"

          if unzip(zip_path, files)
            FileUtils.rm(zip_path)
          else
            raise("Cannot unzip #{zip_path} for #{files}")
          end
        end
      end
    end

    def wget_server_zip tsv, packs
      bucket = apk_id[/\w+$/]
      offset = tsv[/\d+(?=\.tsv$)/]
      suffix = tsv[/(?<=download)(\w\w)(?=_)/]
      packs.filter_map do |pack|
        identifier = if version = pack[/\d+_\d+/]
          version.sub(/_(\d+)$/, "_#{sprintf('%02d', offset)}_00")
        elsif version = preserved_server_file_version[offset.to_i]
          if version.include?('.')
            digits = version.split('.')
            patch = digits[3] || '0'
            version_id = digits.first(3).map{ |int| sprintf('%02d', int) }.join
            sprintf('%s_%02d_%02d', version_id, offset, patch)
          else
            version
          end
        else
          raise PackNotFound.new(
            "Don't know how to download #{pack} from #{tsv}")
        end

        filename = if suffix
          "#{bucket}_#{identifier}_#{suffix}.zip"
        else
          "#{bucket}_#{identifier}.zip"
        end
        url = "https://nyanko-assets.ponosgames.com/iphone/#{bucket}/download/#{filename}"

        wget(AwsCf.new(url).generate, "#{app_data_path}/#{filename}")

        filename
      end.uniq # Different pack files can come from the same zip
    end

    def write_extract_asset pack
      working_dir = "#{extract_asset_path}/#{version}"
      FileUtils.mkdir_p(working_dir)
      pack.write_unit_images(working_dir)
      # Drop extra files, replace old with new files. No downtime
      current = Dir["#{extract_asset_path}/*.png"]
      updated = Dir["#{working_dir}/*.png"]
      version_dir = %r{#{Regexp.escape(version)}/(?=[^/]+\.png$)}
      extra = current - updated.map{ |path| path.sub(version_dir, '') }
      FileUtils.rm(extra) if extra.any?
      FileUtils.mv(updated, extract_asset_path)
      FileUtils.rmdir(working_dir)
    end

    def download_apk
      %w[
        https://d.apkpure.com/b/XAPK/%{id}
        https://d.apkpure.com/b/APK/%{id}
      ].find do |template|
        download_apk_from(sprintf(template, id: apk_id))
      end
    end

    def download_apk_from apk_url
      puts "Downloading APK from #{apk_url}"
      FileUtils.mkdir_p(app_data_path)

      case apk_url
      when %r{apkpure\.com/b/XAPK}
        wget("#{apk_url}?versionCode=#{version_id}0", apk_path)
        extract_xapk('InstallPack.apk')
      when %r{apkpure\.com/b/APK}
        wget("#{apk_url}?versionCode=#{version_id}0", apk_path)
      else
        wget(apk_url, apk_path)
      end
    rescue VersionNotFound, SocketError
      false
    else
      true
    end

    def write_pack
      lang_suffix = if lang_under_en
        ['', "_#{lang_under_en}"]
      else
        ['']
      end

      paths =
        %w[DataLocal resLocal ImageLocal ImageDataLocal UnitLocal].product(
          lang_suffix, ['.list', '.pack']
        ).map(&:join).map do |name|
          "assets/#{name}"
        end

      unzip_apk(*paths, *download_tsv_paths)
    end

    def extract_xapk path
      if unzip_apk(path)
        actual_apk_path = Dir["#{app_data_path}/#{File.basename(path)}"].first
        FileUtils.mv(actual_apk_path, apk_path)
        FileUtils.rmdir(app_data_path)
      else
        raise(VersionNotFound.new("Invalid XAPK for #{version}"))
      end
    end

    def unzip_apk *paths
      unzip(apk_path, paths) || begin
        puts "Removing bogus #{apk_path}..."
        FileUtils.rm_r(data_path(version))
        false
      end
    end

    def each_list dir=nil
      root = dir || app_data_path
      ext = File.extname(root)

      if ext.empty?
        Dir["#{root}/**/*.list"].each do |file| # rubocop:disable Style/ExplicitBlockArgument
          yield(file)
        end
      else
        yield("#{root.delete_suffix(ext)}.list")
      end
    end

    def last_date items
      items.sort_by{ |_, data| data['end_on'] }.
        dig(-1, -1, 'end_on')&.
        strftime('%Y%m%d') || raise(DateNotFound)
    end

    def download_tsv_paths
      IO.popen([
        'zipinfo', '-1', apk_path,
        "assets/download#{lang_under_en}_*.tsv"
      ]).readlines(chomp: true)
    end

    def wget url, path
      File.exist?(path) or begin
        system(
          'wget',
          '--user-agent=Mozilla/5.0 Firefox/145.0',
          '-O', path,
          url) || raise('wget gave an error')
      end
    end

    def unzip zip_path, paths
      system('unzip', '-n', '-j', zip_path, *paths, '-d', app_data_path)
    end

    def lang_output
      lang_under_en || lang
    end

    def data_path path, lang_dir=lang
      "#{Root}/data/#{lang_dir}/#{path}"
    end

    def event_path
      @event_path ||= data_path('events')
    end

    def app_data_path
      @app_data_path ||= data_path("#{version}/app")
    end

    def apk_path
      @apk_path ||= data_path("#{version}/bc-#{lang}.apk")
    end

    def preserved_gacha_path
      @preserved_gacha_path ||= data_path('gacha.yaml', lang_output)
    end

    def preserved_server_file_version_path
      @preserved_server_file_version_path ||= data_path('server.yaml')
    end

    def extract_path
      @extract_path ||= "#{Root}/extract/#{lang}/#{version}"
    end

    def extract_asset_path
      @extract_asset_path ||= "#{Root}/extract/asset/#{lang_output}"
    end

    def version_id
      @version_id ||= version.split('.').map{ |int| sprintf('%02d', int) }.join
    end

    def jwt
      @jwt ||= NyankoAuth.new.generate_jwt(version_id)
    end
  end
end
