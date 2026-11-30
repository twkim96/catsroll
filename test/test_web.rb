# frozen_string_literal: true

require 'battle-cats-rolls/test'

describe BattleCatsRolls::Web do
  include BattleCatsRolls::Test

  text_select_event = '(Select an event here)'
  text_select_banner_filter_unknown = '(9999) Unknown'
  text_select_banner_filter_mola = '(14) '
  text_selected_group = '<optgroup label="Selected:">'
  text_label_gacha_pool = 'Gacha pool:'
  text_label_event_details = 'Event details:'
  text_label_guaranteed_event_details = 'Guaranteed event details:'
  text_label_step_up_event_details = 'Step-up event details:'

  %w[/ /tracks /cats /help /logs].each do |path|
    would "respond 200 for #{path}" do
      expect_request(path)
    end
  end

  would 'respond 200 for am existing cat' do
    expect_request('/cats/1')
  end

  would 'respond 200 for a non-existing cat' do
    expect_request('/cats/9999')
  end

  BattleCatsRolls::Test.web
  BattleCatsRolls::Route.ball_jp.cats.each_key do |id|
    would "respond 200 for /cats/#{id}?lang=jp" do
      expect_request("/cats/#{id}", 'lang=jp')
    end
  end

  describe 'custom event' do
    would 'show a custom gacha selection' do
      expect_request('/tracks', 'event=custom',
        status: 302) do |_, header|
        expect_request(URI.parse(header['location'])) do |body|
          expect(body).include? text_label_gacha_pool
        end
      end
    end
  end

  describe 'banner events filter' do
    would 'drop the banner if empty or invalid' do
      expect_request('/tracks', 'banner=',
        status: 302) do |body, header|
        expect(header['location']).not.include? 'banner='
      end

      expect_request('/tracks', 'banner=invalid',
        status: 302) do |body, header|
        expect(header['location']).not.include? 'banner='
      end
    end

    would 'show no events with a non-existing banner' do
      expect_request('/tracks', 'banner=9999') do |body|
        expect(body).include? text_select_event
        expect(body).not.include? ' ~ ' # Only used for showing an event
      end
    end

    would 'drop the event when the banner does not have it' do
      expect_request('/tracks', 'event=2018-06-06_245&banner=9999',
        status: 302) do |body, header|
        location = header['location']
        expect(location).not.include? 'event='
        expect(location).include? 'banner=9999'
      end
    end
  end

  describe 'banner cats filter' do
    would 'drop the banner if empty or invalid' do
      expect_request('/cats', 'banner_filter=',
        status: 302) do |body, header|
        expect(header['location']).not.include? 'banner_filter='
      end

      expect_request('/cats', 'banner_filter=invalid',
        status: 302) do |body, header|
        expect(header['location']).not.include? 'banner_filter='
      end
    end

    would 'show no cats with a non-existing banner' do
      expect_request('/cats', 'banner_filter=9999') do |body|
        expect(body).include? text_select_banner_filter_unknown
        expect(body).not.include? 'Rare Cat ('
      end
    end

    would 'show cats with a banner existing but not in menu' do
      expect_request('/cats', 'banner_filter=14') do |body|
        expect(body).include? text_select_banner_filter_mola
        expect(body).include? 'Mola King'
        expect(body).not.include? 'Legend Rare Cat ('
      end
    end
  end

  describe 'event pagination' do
    would 'have a next_page link but no prev_page link on page 1' do
      expect_request('/tracks') do |body|
        expect(body).include? '<option value="next_page">'
        expect(body).not.include? '<option value="prev_page">'
      end
    end

    would 'have a prev_page link on page 2' do
      expect_request('/tracks', 'event_page=2') do |body|
        expect(body).include? '<option value="next_page">'
        expect(body).include? '<option value="prev_page">'
      end
    end

    would 'redirect to next page if event=next_page' do
      expect_request('/tracks', 'event=next_page',
        status: 302) do |body, header|
        location = header['location']
        expect(location).include? 'event_page=2'
        expect(location).not.include? 'event='
      end
    end

    would 'redirect to previous page if event=prev_page' do
      expect_request('/tracks', 'event=prev_page&event_page=3',
        status: 302) do |body, header|
        location = header['location']
        expect(location).include? 'event_page=2'
        expect(location).not.include? 'event='
      end
    end

    would 'not go lower than event_page=1' do
      expect_request('/tracks', 'event=prev_page',
        status: 302) do |body, header|
        location = header['location']
        expect(location).not.include? 'event_page='
        expect(location).not.include? 'event='
      end
    end

    would 'show the selected event even when it is not in the current page' do
      expect_request('/tracks', 'event=2018-06-06_245') do |body|
        expect(body).include? text_selected_group
        expect(body).not.include? text_select_event

        expect(body).include? \
          '<option value="2018-06-06_245" selected="selected">'
      end
    end

    would 'use a default event when not specified' do
      expect_request('/tracks') do |body|
        expect(body).not.include? text_selected_group
        expect(body).not.include? text_select_event

        expect(body).include? ' selected="selected">'
        expect(body).include? ' ~ '
      end
    end

    would 'use a default event if the selected one is invalid' do
      expect_request('/tracks', 'event=non-existing',
        status: 302) do |body, header|
        expect(header['location']).not.include? 'event='
      end
    end

    would 'not use a default event when not specified on page 2' do
      expect_request('/tracks', 'event_page=2') do |body|
        expect(body).not.include? text_selected_group
        expect(body).include? text_select_event
      end
    end

    would 'load the last page correctly' do
      last_page = (BattleCatsRolls::Route.ball_en.events.size.to_f /
        BattleCatsRolls::CrystalBall::EventsPerPage).ceil
      last_event = /<option\s+value="2018-06-06_245"\s*>/

      expect_request('/tracks', "event_page=#{last_page}") do |body|
        expect(body).not.include? text_selected_group
        expect(body).include? text_select_event

        expect(body).match? last_event
      end

      expect_request('/tracks', "event_page=#{last_page + 1}") do |body|
        expect(body).not.include? text_selected_group
        expect(body).include? text_select_event

        expect(body).not.match? last_event
      end
    end
  end

  describe 'showing event details' do
    would 'show when details is on even without a seed' do
      expect_request('/tracks', 'event=2018-06-06_245&details=true') do |body|
        expect(body).include? text_label_step_up_event_details
      end

      expect_request('/tracks', 'event=2018-06-08_289&details=true') do |body|
        expect(body).include? text_label_guaranteed_event_details
      end

      expect_request('/tracks', 'event=2018-06-11_266&details=true') do |body|
        expect(body).include? text_label_event_details
      end
    end
  end
end
