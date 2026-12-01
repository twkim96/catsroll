
require 'pork/auto'
require 'battle-cats-rolls/server'
require 'json'
require 'rack/mock'
require 'muack'

describe 'local web features' do
  include Muack::API

  web = BattleCatsRolls::Web.new
  web.call('PATH_INFO' => '/warmup')

  would 'restore every preloaded multi pool without losing translated metadata' do
    route = BattleCatsRolls::Route.new(BattleCatsRolls::Request.new(
      'QUERY_STRING' => 'lang=kr&seed=2762818371&count=300&event=2026-02-13_1042'))
    data = BattleCatsRolls::TrackApi.multi_data(route)
    metadata = data.fetch(:cat_metadata)
    references = []

    data.fetch(:regions).each do |lang, region|
      ball = BattleCatsRolls::Route.public_send("ball_#{lang}")
      pools = region[:events].filter_map do |event|
        [event[:pool], BattleCatsRolls::TrackApi.pool_data_for(ball, event[:event])] if event[:pool]
      end
      region[:tickets].each_value do |ticket|
        pools << [ticket[:pool],
          BattleCatsRolls::TrackApi.compact_find_pool_data(ball, ticket[:event])]
      end
      pools.each do |packed, expected|
        references.concat(packed.fetch(:cats).values)
        restored = packed.merge(cats: packed[:cats].transform_values{ |index| metadata.fetch(index) })
        expect(restored).eq expected
      end
    end

    # Repeated cats really share wire records; complete pool equivalence above
    # includes names/descriptions, slots, rates, versions and ticket metadata.
    expect(references.length > references.uniq.length).eq true
    expect(data[:regions]['kr'][:events].any? do |event|
      event[:event] == '2026-02-13_1042' && event[:pool]
    end).eq true
  end

  would 'preserve 999 rows and correct oversized counts in regular and multi tracks' do
    [999, 1000, 9999].each do |count|
      route = BattleCatsRolls::Route.new(BattleCatsRolls::Request.new(
        'QUERY_STRING' => "lang=kr&count=#{count}"))
      expect(route.count).eq 999
      data = BattleCatsRolls::TrackApi.multi_data(route)
      expect(data.dig(:initial, :count)).eq 999
      expect(data.dig(:limits, :count)).eq 999
    end
    response = Rack::MockRequest.new(web).get('/tracks?lang=kr&seed=12345&count=1000')
    expect(response.status).eq 302
    params = Rack::Utils.parse_query(URI(response['location']).query)
    expect(params['count']).eq '999'
    expect(params['seed']).eq '12345'
    response = Rack::MockRequest.new(web).get('/multi?lang=kr&count=1000')
    count_input = response.body[/<input id="multi_count"[^>]*>/]
    expect(count_input.include?('max=')).eq false
  end

  %w[/seed-views /multi].each do |path|
    would "respond 200 for #{path}" do
      response = Rack::MockRequest.new(web).get(path)
      expect(response.status).eq 200
    end
  end

  would 'render multi as a desktop layout with collapsible found cats' do
    response = Rack::MockRequest.new(web).get('/multi?lang=kr')

    expect(response.status).eq 200
    expect(response.body.include?("setAttribute('content', 'width=1200')")).eq true
    expect(response.body.include?('id="multi_found"')).eq true
    expect(response.body.include?('id="multi_found_cats"')).eq true
    expect(response.body.include?('id="multi_event_filter_dialog"')).eq true
    expect(response.body.include?('id="multi_event_filter_suggestions"')).eq true
    expect(response.body.include?('id="multi_find_dialog"')).eq true
    expect(response.body.include?('id="multi_find_result"')).eq true
    expect(response.body.include?('id="multi_find_result_status"')).eq true
    expect(response.body.include?('id="multi_find_result_content"')).eq true
    expect(response.body.include?('id="multi_find_optimization"')).eq true
    expect(response.body.include?('id="multi_find_max_guaranteed"')).eq true
    expect(response.body.include?('id="multi_find_max_platinum"')).eq true
    expect(response.body.include?('id="multi_find_max_legend_ticket"')).eq true
    expect(response.body.include?('id="multi_find_reset"')).eq true
    expect(response.body.include?('id="multi_find_help"')).eq true
    expect(response.body.include?('id="multi_find_help_dialog"')).eq true
    expect(response.body.include?('id="multi_plan_panel"')).eq true
    expect(response.body.include?('id="multi_plan_mode"')).eq true
    expect(response.body.include?('id="multi_plan_load"')).eq true
    expect(response.body.include?('id="multi_plan_name"')).eq true
    expect(response.body.include?('id="multi_plan_reset"')).eq true
    expect(response.body.include?('id="multi_plan_save"')).eq true
    expect(response.body.include?('id="multi_plan_selected_cats"')).eq true
    expect(response.body.include?('id="multi_plan_dialog"')).eq true
    expect(response.body.include?('id="multi_plan_cats_dialog"')).eq true
    expect(response.body.include?('id="multi_plan_cats_list"')).eq true
    expect(response.body.include?('id="multi_plan_log"')).eq true
    expect(response.body.include?('id="multi_plan_log_list"')).eq true
    expect(response.body.include?('id="multi_plan_route"')).eq true
    expect(response.body.include?('id="multi_plan_route_list"')).eq true
    expect(response.body.include?('id="multi_plan_info_name"')).eq true
    expect(response.body.include?('id="multi_plan_info_status"')).eq true
    expect(response.body.include?('id="multi_plan_info_reset"')).eq true
    expect(response.body.include?('id="multi_plan_info_save"')).eq true
    expect(response.body.include?('id="multi_plan_cats_title">플랜 정보')).eq true
    expect(response.body.include?('id="multi_plan_confirm_dialog"')).eq true
    expect(response.body.index('id="multi_find_result"')).lt(
      response.body.index('id="multi_plan_panel"'))
    expect(response.body.index('id="multi_found"')).lt(
      response.body.index('id="multi_find_panel"'))
    expect(response.body.index('id="multi_find_panel"')).lt(
      response.body.index('id="multi_find_result"'))
    expect(response.body.index('id="multi_plan_panel"')).lt(
      response.body.index('id="multi_plan_route"'))
    expect(response.body.index('id="multi_plan_route"')).lt(
      response.body.index('id="multi_tables"'))
    expect(response.body.scan('Find route 플랜').length).eq 2
    expect(response.body.include?('Find route 목표')).eq true
    expect(response.body.index('id="multi_plan_reset"')).lt(
      response.body.index('id="multi_plan_save"'))
    expect(response.body.include?('검색 기준 안내')).eq true
    expect(response.body.include?('value="cost" selected>최소코스트')).eq true
    expect(response.body.include?('value="cost40">최소코스트(40)')).eq true
    expect(response.body.include?('value="cost50">최소코스트(50)')).eq true
    expect(response.body.include?('value="distance">최단거리')).eq true
    expect(response.body.include?('value="extra">추가 뽑기')).eq true
    expect(response.body.include?('value="balance" hidden>탐욕')).eq true
    expect(response.body.include?('id="multi_find_extra_controls" class="multi-find-extra-controls" hidden')).eq true
    expect(response.body.include?('value="pareto" hidden>파레토 (이전 설정)')).eq true
    expect(response.body.include?('울슈레와 레전드레어마다')).eq true
    expect(response.body.include?('각각 0.14점을 빼서')).eq true
    expect(response.body.include?('탐욕 코스트는 0점 아래로 내려가지 않으므로')).eq true
    expect(response.body.include?('max(0.2, 최소코스트 × 15%)')).eq true
    expect(response.body.include?('레어티켓 1회를 0.027점으로 계산')).eq true
    expect(response.body.include?('레어티켓 1회를 0.033점으로 계산')).eq true
    expect(response.body.include?('id="multi_find_title"')).eq false
    expect(response.body.include?('id="multi_find_targets" type="text" readonly')).eq true
    expect(response.body.include?('aria-label="선택한 캐릭터 필터 열기"')).eq true
    expect(response.body.index('id="multi_find_filter"')).lt(
      response.body.index('id="multi_find_optimization"'))
    expect(response.body.index('id="multi_find_reset"')).lt(
      response.body.index('id="multi_find_help"'))
    expect(response.body.include?('Use ticket')).eq false
    expect(response.body.include?('1A부터 목표 캐릭터 최적 경로 계산')).eq false
    expect(response.body.include?('/asset/multi-find.js?')).eq true
    expect(response.body.include?('/asset/multi-find-catalog.js?')).eq true
    expect(response.body.include?('/asset/multi-share.js?')).eq true
    expect(response.body.include?('/asset/multi-track-virtual.js?')).eq true
    expect(response.body.include?('/asset/multi-find.css?')).eq true
    expect(response.body.include?('/asset/multi-find-engine.js?')).eq true
    expect(response.body.include?('/asset/multi-plan.js?')).eq true
    expect(response.body.include?('/asset/multi-plan.css?')).eq true
    expect(response.body.include?('/asset/table-share.js?')).eq true
    expect(response.body.include?(
      'data-html2canvas="/asset/html2canvas.min.js?1.4.1"')).eq true
    expect(response.body.include?('data-find-worker="/asset/multi-find-worker.js?')).eq true
    expect(response.body.include?('data-find-engine="/asset/multi-find-engine.js?')).eq true
    expect(response.body.include?('/asset/event-filter.css?')).eq true
    expect(response.body.include?('/asset/event-series-search.js?')).eq true
    expect(response.body.include?('@media (max-width: 820px)')).eq false
    expect(response.body.include?('id="multi_share_notice"')).eq true
    expect(response.body.include?('기존 브라우저 설정은 바뀌지 않습니다')).eq true
    expect(response.body.index('multi_event_filter_selected_title')).lt(
      response.body.index('data-multi-filter-reset'))
    expect(response.body.index('data-multi-filter-reset')).lt(
      response.body.index('multi_event_filter_series_title'))

    payload = JSON.parse(response.body[/<script id="multi_track_data"[^>]*>(.*?)<\/script>/m, 1])
    expect(payload.dig('limits', 'rows')).eq 8
    event = payload.dig('regions', 'kr', 'events').find{ |item| item['series_id'] }
    expect(event['series_id']).eq(
      BattleCatsRolls::Route.ball_kr.gacha.dig(
        BattleCatsRolls::Route.ball_kr.events[event['event']]['id'], 'series_id'))
    named_event = payload.dig('regions', 'kr', 'events').find do |item|
      item['series_id'] == 6
    end
    expect(payload.dig('regions', 'kr', 'series_names', '6')).
      eq '초고대 전설의 용사 울트라 소울즈'
    expect(named_event.key?('series_name')).eq false
    event_info = BattleCatsRolls::Route.ball_kr.events[event['event']]
    expect(event['start_on']).eq event_info['start_on'].to_s
    expect(event['end_on']).eq event_info['end_on'].to_s

    find_cats = payload['find_cats']
    expect(find_cats.empty?).eq false
    expect(find_cats.all?{ |cat| [2, 3, 4, 5].include?(cat['rarity']) }).eq true
    expect(find_cats.none? do |cat|
      BattleCatsRolls::TrackApi::RegularRareCatIds.include?(cat['id']) ||
        BattleCatsRolls::TrackApi::RegularSupaCatIds.include?(cat['id'])
    end).eq true
    expect(find_cats.find{ |cat| cat['id'] == 111 }['name']).eq '세레스'
    expect(find_cats.find{ |cat| cat['id'] == 132 }['name']).eq '귀요미'
    expect(find_cats.find{ |cat| cat['id'] == 564 }['name']).eq '아쿠아슈터 사키'

    find_series = payload['find_series']
    expect(find_series.empty?).eq false
    expect(find_series.all? do |series|
      series['cat_ids'].uniq.size == series['cat_ids'].size
    end).eq true
    soul_series = find_series.find{ |series| series['id'] == 6 }
    platinum_series = find_series.find{ |series| series['id'] == 21 }
    expect(soul_series['label']).eq '초고대 전설의 용사 울트라 소울즈'
    expect(soul_series['aliases']).include?('울소')
    expect(platinum_series['cat_ids'].size).gt soul_series['cat_ids'].size

    ticket = payload.dig('regions', 'kr', 'tickets', 'platinum')
    expect(ticket['kind']).eq 'platinum'
    expect(ticket.dig('pool', 'platinum')).eq 'platinum'
    expect(ticket.dig('pool', 'rates', 'uber')).eq 10_000
    expect(ticket.dig('pool', 'rates', 'legend')).eq 0

    ball = BattleCatsRolls::Route.ball_kr
    today = Date.today
    candidates = ball.events.select{ |_, info| info['platinum'] == 'platinum' }
    active = candidates.select do |_, info|
      info['start_on'] <= today && today < info['end_on']
    end
    started = candidates.select{ |_, info| info['start_on'] <= today }
    expected_ticket = active.max_by{ |_, info| info['start_on'] } ||
      started.max_by{ |_, info| info['start_on'] } ||
      candidates.min_by{ |_, info| info['start_on'] }
    expect(ticket['event']).eq expected_ticket.first

    legend_ticket = payload.dig('regions', 'kr', 'tickets', 'legend')
    expect(legend_ticket['kind']).eq 'legend'
    expect(legend_ticket.dig('pool', 'platinum')).eq 'legend'
    expect(legend_ticket.dig('pool', 'rates', 'uber')).eq 9_500
    expect(legend_ticket.dig('pool', 'rates', 'legend')).eq 500
    legend_candidates = ball.events.select{ |_, info| info['platinum'] == 'legend' }
    legend_active = legend_candidates.select do |_, info|
      info['start_on'] <= today && today < info['end_on']
    end
    legend_started = legend_candidates.select do |_, info|
      info['start_on'] <= today
    end
    expected_legend_ticket = legend_active.max_by{ |_, info| info['start_on'] } ||
      legend_started.max_by{ |_, info| info['start_on'] } ||
      legend_candidates.min_by{ |_, info| info['start_on'] }
    expect(legend_ticket['event']).eq expected_legend_ticket.first
  end

  would 'load table sharing on the regular track page' do
    response = Rack::MockRequest.new(web).get('/?lang=kr')

    expect(response.status).eq 200
    expect(response.body.include?('/asset/table-share.js?')).eq true
    expect(response.body.include?(
      'data-html2canvas="/asset/html2canvas.min.js?1.4.1"')).eq true
  end

  would 'offer PNG and isolated URL sharing behind an editable row limit modal' do
    table_share = File.read('lib/battle-cats-rolls/asset/table-share.js')
    recent_seeds = File.read('lib/battle-cats-rolls/asset/recent-seeds.js')
    multi_find = File.read('lib/battle-cats-rolls/asset/multi-find.js')
    multi_find_css = File.read('lib/battle-cats-rolls/asset/multi-find.css')
    multi_track = File.read('lib/battle-cats-rolls/asset/multi-track.js')
    multi_share = File.read('lib/battle-cats-rolls/asset/multi-share.js')
    multi_plan = File.read('lib/battle-cats-rolls/asset/multi-plan.js')
    multi_plan_css = File.read('lib/battle-cats-rolls/asset/multi-plan.css')
    multi_view = File.read('lib/battle-cats-rolls/view/multi.erb')

    expect(table_share.include?('몇 번까지 포함할까요?')).eq true
    expect(table_share.include?('Find route 도착 위치')).eq true
    expect(table_share.include?('left:-100000px')).eq true
    expect(table_share.include?('trimMultiRows')).eq true
    expect(table_share.include?('open: open')).eq true
    expect(table_share.include?('data-table-share-action="save"')).eq true
    expect(table_share.include?('data-table-share-action="copy"')).eq true
    expect(table_share.include?('data-table-share-action="link"')).eq true
    expect(table_share.include?('PNG 복사')).eq true
    expect(table_share.include?('navigator.share')).eq true
    expect(table_share.include?('>취소</button>')).eq false
    expect(recent_seeds.include?('share.textContent = "공유"')).eq true
    expect(recent_seeds.include?('CatsRollTableShare.open()')).eq true
    expect(recent_seeds.include?('isSharedMultiSession()')).eq true
    expect(recent_seeds.include?('plan.id = "recent-seeds-plan"')).eq true
    expect(recent_seeds.include?('plan.textContent = "플랜"')).eq true
    expect(recent_seeds.include?('bottom:20vh')).eq true
    expect(recent_seeds.include?('.recent-seeds-plan[hidden]')).eq true
    expect(recent_seeds.include?('MultiPlanApp.openInfo()')).eq true
    expect(multi_find.include?('getDestination: function')).eq true
    expect(multi_find.include?('getShareSettings: function')).eq true
    expect(multi_find.include?('scheduleAware: settings.scheduleAware')).eq true
    expect(multi_find.include?('routeScheduleValid')).eq true
    expect(multi_find.include?('scheduleStartDay')).eq true
    expect(multi_find.include?('els.schedule.addEventListener("click"')).eq true
    expect(multi_find_css.include?('.multi-find-schedule.is-active')).eq true
    expect(multi_view.include?('id="multi_find_schedule"')).eq true
    expect(multi_view.include?('배너 일정 순서 고려')).eq true
    expect(multi_view.include?('미래 배너를 사용한 뒤에는 이미 종료된 이전 배너로 돌아갈 수 없습니다')).eq true
    expect(multi_find.include?('decorateRouteMarks: function')).eq true
    expect(multi_find.include?('els.targets.addEventListener("click", openFilterDialog)')).eq true
    expect(multi_find.include?('els.reset.addEventListener("click", resetTargets)')).eq true
    expect(multi_find.include?('data-action="apply-settings"')).eq true
    expect(multi_find.include?('if (mainApply && !mainApply.disabled) mainApply.click()')).eq true
    expect(multi_find_css.include?('.multi-find-inline-apply')).eq true
    expect(multi_find.include?('resultContent: doc.getElementById')).eq true
    expect(multi_find.include?('showResult("완료"')).eq true
    expect(multi_find.include?('회 × 1 = 기본 코스트 ')).eq true
    expect(multi_find.include?('= 탐욕 코스트 ')).eq true
    expect(multi_find.include?("'회 × 0.14 = 탐욕 코스트 '")).eq true
    expect(multi_find.include?('result.optimization === "pareto"')).eq true
    expect(multi_find.include?('목표 외 울슈레·레전드레어')).eq true
    expect(multi_find.include?('result.status === "partial"')).eq true
    expect(multi_find.include?('최적성 미확인')).eq true
    expect(multi_find_css.include?('.multi-find-result.is-partial')).eq true
    expect(multi_find_css.include?('.multi-find-result > summary::before')).eq true
    expect(multi_find_css.include?('.multi-find-result[open] > summary::before')).eq true
    expect(multi_find.include?('"확뽑 후 도착 · " + action.next')).eq true
    expect(multi_find.include?('MultiShareApp.setFindSettings(settings)')).eq true
    expect(multi_track.include?('getShareState: function')).eq true
    expect(multi_track.include?('outputs.length > 5')).eq true
    expect(multi_track.include?('scrollTrackPage')).eq true
    expect(multi_track.include?('data-multi-track-scroll')).eq true
    multi_virtual = File.read('lib/battle-cats-rolls/asset/multi-track-virtual.js')
    expect(multi_virtual.include?('Number(navigator.maxTouchPoints || 0) > 1')).eq true
    expect(multi_virtual.include?('return "iphone"')).eq true
    expect(multi_track.include?(
      'virtualizedAppleSafariDevices = { ipad: true, iphone: true }')).eq true
    expect(multi_track.include?('bufferChunks: 2')).eq true
    expect(multi_track.include?('multi-track:window-updated')).eq true
    expect(multi_track.include?('populateCaptureClone')).eq true
    expect(multi_track.include?('data-plan-column-index')).eq true
    expect(multi_track.include?('loadPlanState: function')).eq true
    expect(multi_track.include?('isolatedPlanSession')).eq true
    expect(multi_track.include?('MultiPlanApp.decorateMarks(copy)')).eq true
    expect(multi_track.include?('getPlanSelectedCats: function')).eq true
    expect(multi_track.include?('getPlanMarkLabel: function')).eq true
    expect(multi_track.include?('data-plan-pick-variant')).eq true
    expect(multi_track.include?('cat.rerolled.guaranteed, row, "RG"')).eq true
    expect(multi_plan.include?('battle-cats-rolls.multiPlans.v1')).eq true
    expect(multi_plan.include?('변경 내용은 플랜 저장을 누를 때만 반영됩니다')).eq true
    expect(multi_plan.include?('event.stopPropagation()')).eq true
    expect(multi_plan.include?('els.mode.checked = true')).eq true
    expect(multi_plan.include?('플랜 덮어쓰기')).eq true
    expect(multi_plan.include?('findPlanByName')).eq true
    expect(multi_plan.include?('removePlan')).eq true
    expect(multi_plan.include?('data-plan-locked')).eq true
    expect(multi_plan.include?('trackFingerprint')).eq true
    expect(multi_plan.include?('summarizeCats')).eq true
    expect(multi_plan.include?('buildRoutePlan')).eq true
    expect(multi_plan.include?('data-plan-pick-kind')).eq true
    expect(multi_plan.include?('allowAutomaticSpecial: true')).eq true
    expect(multi_plan.include?('pruneInvalid: removing')).eq true
    expect(multi_plan.include?('title: "뒤쪽 선택 함께 해제"')).eq true
    expect(multi_plan.include?('함께 사라지는 선택')).eq true
    expect(multi_plan.include?('prunedMarks.map(markRemovalLabel)')).eq true
    expect(multi_plan.include?('acceptLabel: "함께 해제"')).eq true
    expect(multi_plan.include?('특수뽑기 시 도달 가능')).eq true
    expect(multi_plan.include?('도달할 수 없는 뒤쪽 좌표')).eq true
    expect(multi_plan.include?('현재 구성으로 도달 불가')).eq true
    expect(multi_plan.include?('저장되지 않은 플랜 변경사항이 있습니다')).eq true
    expect(multi_plan.include?('공유받은 임시 플랜입니다')).eq true
    expect(multi_plan.include?('getShareState: sharePlanState')).eq true
    expect(multi_plan.include?('openInfo: openSelectedCatsDialog')).eq true
    expect(multi_plan.include?('multi_plan_info_status')).eq true
    expect(multi_plan.include?('getTargetIds')).eq true
    expect(multi_find.include?('getTargetCats: function')).eq true
    expect(multi_plan.include?('getNonRegularRareIds')).eq true
    expect(multi_plan.include?('getNonRegularSuperRareIds')).eq true
    expect(multi_plan.include?('missingTargetCats')).eq true
    expect(multi_plan.include?('못 먹은 목표')).eq true
    expect(multi_plan.include?('planRouteEntries')).eq true
    expect(multi_plan.include?('multi-plan-route-badge is-target')).eq true
    expect(multi_plan.include?('multi-plan-route-badge is-selected')).eq true
    expect(multi_plan.include?('planLogEntries')).eq true
    expect(multi_plan.include?('openSelectedCatsDialog')).eq true
    expect(multi_plan_css.include?('.multi-plan-cat-tag.is-rare')).eq true
    expect(multi_plan_css.include?('.multi-plan-cat-tag.is-supa')).eq true
    expect(multi_plan_css.include?('.multi-plan-cat-tag.is-missing-target')).eq true
    expect(multi_plan_css.include?('.multi-plan-log summary')).eq true
    expect(multi_plan_css.include?('.multi-plan-route-details')).eq true
    expect(multi_plan_css.include?('.multi-plan-route-badge.is-target')).eq true
    expect(multi_plan_css.include?('.multi-plan-route-badge.is-selected')).eq true
    expect(multi_plan.include?(
      'els.reset.addEventListener("click", requestPlanReset)')).eq true
    expect(multi_plan.include?('저장된 플랜은 변경되지 않았습니다')).eq true
    expect(multi_plan_css.include?('.multi-plan-marked::after')).eq true
    expect(multi_plan_css.include?('.multi-plan-delete')).eq true
    expect(multi_plan_css.include?('.multi-plan-summary-output')).eq true
    expect(multi_plan_css.include?('.multi-plan-cats-dialog')).eq true
    expect(multi_plan_css.include?('.multi-plan-cat-tag.is-uber')).eq true
    expect(multi_plan_css.include?('.multi-plan-cat-target')).eq true
    expect(multi_plan_css.include?(
      'grid-template-columns: repeat(4, minmax(0, 1fr))')).eq true
    expect(multi_plan_css.include?('overflow-x: hidden')).eq true
    expect(multi_plan_css.include?('.multi-plan-route')).eq true
    expect(multi_plan_css.include?('.multi-plan-next')).eq true
    expect(multi_plan_css.include?('.multi-plan-route-line')).eq true
    expect(multi_plan_css.include?('.multi-plan-cell-notice')).eq true
    expect(multi_plan_css.include?('z-index: 0')).eq true
    expect(multi_plan_css.include?('max-width: none')).eq true
    expect(table_share.include?('MultiTrackApp.getRowCount()')).eq true
    expect(multi_view.include?('.multi-track-app.is-ipad .multi-track-table th')).eq false
    expect(multi_view.include?('position: -webkit-sticky')).eq true
    expect(multi_track.include?('MultiShareApp.setTrackState')).eq true
    expect(multi_share.include?('payload.r.slice(0, 8)')).eq true
    expect(multi_share.include?('getPlanState: function')).eq true
    expect(multi_share.include?('setPlanState: setPlanState')).eq true
    expect(multi_share.include?('url.hash = "share=" + codec.encode(payload)')).eq true
    expect(table_share.include?('fullTableWidth')).eq true
    expect(multi_share.include?('공유 링크로 연 임시 세션')).eq false
  end

  would 'render the TSV admin controls on seed view stats' do
    response = Rack::MockRequest.new(web).get('/seed-views')

    expect(response.body.include?('KR/JP TSV 업데이트 + 배포')).eq true
    expect(response.body.include?('KR/JP TSV 업데이트 확인')).eq true
    expect(response.body.include?('/asset/seed-view-admin.js?')).eq true
    expect(response.body.include?('top: 42%')).eq true
    expect(response.body.include?('transform: translate(-50%, -50%)')).eq true
    expect(response.body.include?('/asset/table-share.js?')).eq false
  end

  would 'render the event filter modal and its reset control' do
    response = Rack::MockRequest.new(BattleCatsRolls::Server).get('/?lang=kr')
    event_filter_css = File.read('lib/battle-cats-rolls/asset/event-filter.css')

    expect(response.status).eq 200
    expect(response.body.include?('id="event_filter_button"')).eq true
    expect(response.body.include?('id="event_filter_dialog"')).eq true
    expect(response.body.include?('data-event-filter-backdrop')).eq true
    expect(response.body.include?('data-event-filter-reset')).eq true
    expect(response.body.include?('id="event_filter_suggestions"')).eq true
    expect(response.body.include?('/asset/event-filter.css?')).eq true
    expect(response.body.include?('/asset/event-series-search.js?')).eq true
    expect(response.body.include?('/asset/event-filter.js?')).eq true
    expect(response.body.index('event_filter_selected_title')).lt(
      response.body.index('data-event-filter-reset'))
    expect(response.body.index('data-event-filter-reset')).lt(
      response.body.index('event_filter_series_title'))
    expect(event_filter_css.include?('align-items: flex-start')).eq true
    expect(event_filter_css.include?(
      '.event-filter-search-wrap > input[type="search"]')).eq true
    expect(event_filter_css.include?(
      'padding: max(9dvh, calc((100dvh - 760px) / 2)) 0')).eq true
    expect(event_filter_css.include?('padding: 6dvh 0')).eq true
  end

  would 'show every event from the selected series without event pagination' do
    ball = BattleCatsRolls::Route.ball_kr
    expected = ball.events.select do |_, info|
      ball.gacha.dig(info['id'], 'series_id') == 24
    end.keys.sort
    request = Rack::MockRequest.new(BattleCatsRolls::Server)
    ['', '&banner='].each do |banner|
      response = request.get("/?event_series=24&lang=kr#{banner}")
      response = request.get(response['location']) if response.redirect?
      rendered = response.body.scan(/<option\s+value="(\d{4}-\d{2}-\d{2}_\d+)"/).
        flatten.sort

      expect(response.status).eq 200
      expect(rendered).eq expected
      expect(response.body.include?('name="event_series" value="24"')).eq true
      expect(response.body.include?('Customize...')).eq true
    end
  end

  would 'combine selected event series with OR semantics' do
    ball = BattleCatsRolls::Route.ball_kr
    expected = ball.events.select do |_, info|
      [24, 28].include?(ball.gacha.dig(info['id'], 'series_id'))
    end.keys.sort
    response = Rack::MockRequest.new(BattleCatsRolls::Server).get(
      '/?event_series=24&event_series=28&lang=kr')
    rendered = response.body.scan(/<option\s+value="(\d{4}-\d{2}-\d{2}_\d+)"/).
      flatten.sort

    expect(response.status).eq 200
    expect(rendered).eq expected
  end

  would 'allow series zero without coercing invalid filters to zero' do
    ball = BattleCatsRolls::Route.ball_kr
    expected = ball.events.select do |_, info|
      ball.gacha.dig(info['id'], 'series_id') == 0
    end.keys.sort
    request = Rack::MockRequest.new(BattleCatsRolls::Server)
    response = request.get('/?event_series=invalid&event_series=0&lang=kr')
    response = request.get(response['location']) if response.redirect?
    rendered = response.body.scan(/<option\s+value="(\d{4}-\d{2}-\d{2}_\d+)"/).
      flatten.sort

    expect(response.status).eq 200
    expect(rendered).eq expected
    expect(response.body.scan(/name="event_series"/).size).eq 1
  end

  would 'combine the selected event series and the banner with OR semantics' do
    ball = BattleCatsRolls::Route.ball_kr
    expected = ball.events.select do |_, info|
      [3, 6, 9].include?(ball.gacha.dig(info['id'], 'series_id'))
    end.keys.sort
    request = Rack::MockRequest.new(BattleCatsRolls::Server)
    ['/', '/seek'].each do |path|
      ['', '&compute=client'].each do |compute|
        response = request.get(
          "#{path}?seed=2762818371&event_series=3&event_series=6&banner=9&lang=kr#{compute}")
        response = request.get(response['location']) if response.redirect?
        rendered = response.body.scan(/<option\s+value="(\d{4}-\d{2}-\d{2}_\d+)"/).
          flatten.sort

        expect(response.status).eq 200
        expect(rendered).eq expected
        banner_select = response.body[/<select id="banner_select".*?<\/select>/m]
        expect(banner_select.match?(/value="9"\s+selected="selected"/)).eq true
        expect(response.body.include?('name="event_series" value="3"')).eq true
        expect(response.body.include?('name="event_series" value="6"')).eq true
      end
    end
  end

  would 'show no dated events safely when neither selected filter has events' do
    request = Rack::MockRequest.new(BattleCatsRolls::Server)
    %w[kr jp].each do |lang|
      ['', '&compute=client'].each do |compute|
        response = request.get(
          "/tracks?seed=2762818371&event_series=99999&banner=99999&lang=#{lang}#{compute}")
        rendered = response.body.scan(/<option\s+value="(\d{4}-\d{2}-\d{2}_\d+)"/).
          flatten

        expect(response.status).eq 200
        expect(rendered).eq []
        expect(response.body.include?('(Select an event here)')).eq true
        expect(response.body.include?('Customize...')).eq true
        expect(response.body.include?('id="find_select"')).eq false
      end
    end

    response = request.get(
      '/tracks?seed=2762818371&event_series=3&banner=3&lang=kr&compute=client')
    expect(response.status).eq 200
    expect(response.body.include?('id="find_select"')).eq true
    expect(response.body.include?('/asset/track-client.js')).eq true
    expect(response.body.include?('2762818371')).eq true
  end

  would 'replace an event outside both filters and preserve their selections' do
    ball = BattleCatsRolls::Route.ball_kr
    outside = ball.events.find do |_, info|
      ball.gacha.dig(info['id'], 'series_id') == 3
    end.first
    request = Rack::MockRequest.new(BattleCatsRolls::Server)
    response = request.get(
      "/?event=#{outside}&event_series=24&event_series=28&banner=24&lang=kr")

    expect(response.status).eq 302
    location = response['location']
    expect(location.include?("event=#{outside}")).eq false
    expect(location.include?('event_series=24')).eq true
    expect(location.include?('event_series=28')).eq true
    expect(location.include?('banner=24')).eq true
    response = request.get(location)
    expect(response.status).eq 200
    selected = response.body[/<option\s+value="(\d{4}-\d{2}-\d{2}_\d+)"\s+selected=/, 1]
    selected_series = ball.gacha.dig(ball.events.fetch(selected)['id'], 'series_id')
    expect([24, 28].include?(selected_series)).eq true
  end

  would 'use the same series and banner union for the client event API' do
    ball = BattleCatsRolls::Route.ball_kr
    expected = ball.events.select do |_, info|
      [24, 28].include?(ball.gacha.dig(info['id'], 'series_id'))
    end.keys.sort
    response = Rack::MockRequest.new(BattleCatsRolls::Server).get(
      '/events.json?event_series=24&event_series=28&banner=28&lang=kr')
    data = JSON.parse(response.body)
    rendered = (data['upcoming'] + data['past']).map{ |item| item['value'] }.sort

    expect(response.status).eq 200
    expect(rendered).eq expected
  end

  would 'preserve an event matching either the local filter or the banner' do
    ball = BattleCatsRolls::Route.ball_kr
    request = Rack::MockRequest.new(BattleCatsRolls::Server)
    [3, 1].each do |series_id|
      event = ball.events.find do |_, info|
        ball.gacha.dig(info['id'], 'series_id') == series_id
      end.first
      response = request.get(
        "/tracks?seed=2762818371&event=#{event}&event_series=3&banner=1&lang=kr&compute=client")
      response = request.get(response['location']) if response.redirect?
      expect(response.status).eq 200
      selected = response.body[/<option\s+value="(\d{4}-\d{2}-\d{2}_\d+)"\s+selected=/, 1]
      expect(selected).eq event
    end
  end

  would 'serve searchable event series metadata' do
    response = Rack::MockRequest.new(BattleCatsRolls::Server).get(
      '/events.json?lang=kr&catalog=series')
    data = JSON.parse(response.body)
    series = data['series'].find{ |item| item['id'] == 24 }
    ball = BattleCatsRolls::Route.ball_kr
    expected_count = ball.events.count do |_, info|
      ball.gacha.dig(info['id'], 'series_id') == 24
    end

    expect(response.status).eq 200
    expect(series['count']).eq expected_count
    expect(series['label']).eq '강철군대 아이언워즈'
    expect(series['aliases'].any?{ |name| name.include?('곡사포대 런처즈') }).eq true
    expect(series['aliases'].any?{ |name| name.include?('좀비에 강력한') }).eq true
    expect(series['aliases'].include?('979')).eq true

    ultra_souls = data['series'].find{ |item| item['id'] == 6 }
    expect(ultra_souls['label']).eq '초고대 전설의 용사 울트라 소울즈'
    expect(ultra_souls['aliases'].any?{ |name| name.include?('냥꽃 할배') }).eq true
    expect(ultra_souls['aliases'].include?('울소')).eq true
    expect(ultra_souls['aliases'].include?('석공 냥돌이')).eq true
    expect(ultra_souls['aliases'].include?('이동요새 카무이')).eq true
    expect(ultra_souls['aliases'].include?('고양이 보살')).eq false

    kachi = data['characters'].find{ |item| item['id'] == 138 }
    agent = data['characters'].find{ |item| item['id'] == 811 }
    expect(data['characters'].map{ |item| item['id'] }.uniq.size).
      eq data['characters'].size
    expect(data['characters'].all? do |item|
      item['series_ids'].uniq.size == item['series_ids'].size
    end).eq true
    expect(kachi['name']).eq '석공 냥돌이'
    expect(kachi['names']).include?('이동요새 카무이')
    expect(kachi['series_ids']).include?(6)
    expect(agent['names']).include?('에이전트 스탈')
    expect(agent['series_ids']).include?(39)
    expect(agent['series_ids']).include?(42)

    jp_response = Rack::MockRequest.new(BattleCatsRolls::Server).get(
      '/events.json?lang=jp&catalog=series')
    jp_data = JSON.parse(jp_response.body)
    jp_ultra_souls = jp_data['series'].find{ |item| item['id'] == 6 }
    expect(jp_response.status).eq 200
    expect(jp_ultra_souls['aliases'].include?('석공 냥돌이')).eq true
    expect(jp_data['characters'].find{ |item| item['id'] == 138 }['name']).
      eq '석공 냥돌이'

    shortcuts = {
      1 => '다군', 3 => '갤걸', 4 => '드엠', 18 => '갓즈',
      19 => '울고축', 24 => '아워즈', 27 => '하고축', 28 => '걸몬',
      42 => '울하고축'
    }
    shortcuts.each do |series_id, shortcut|
      item = data['series'].find{ |candidate| candidate['id'] == series_id }
      expect(item['aliases'].include?(shortcut)).eq true
    end

    fallback = data['series'].find{ |item| item['id'] == 35 }
    expect(fallback['label'].empty?).eq false
    expect(fallback['aliases'].include?(fallback['label'])).eq true
  end

  would 'share the series filter with custom gacha while keeping Custom visible' do
    ball = BattleCatsRolls::Route.ball_kr
    expected = ball.gacha.select do |_, info|
      info['series_id'] == 24
    end.keys.reverse
    request = Rack::MockRequest.new(BattleCatsRolls::Server)
    response = request.get('/?event=custom&event_series=24&lang=kr')
    response = request.get(response['location']) if response.redirect?
    custom_select = response.body[/<select id="custom_select".*?<\/select>/m]
    rendered = custom_select.to_s.scan(/<option\s+value="(\d+)"/).
      flatten.map(&:to_i)

    expect(response.status).eq 200
    expect(response.body.include?('Customize...')).eq true
    expect(response.body.include?('(Select an event here)')).eq false
    expect(response.body.include?('id="custom_event_filter_button"')).eq false
    expect(rendered).eq expected
  end

  would 'reject an invalid TSV admin password' do
    previous = ENV['TSV_ADMIN_PASSWORD']
    ENV['TSV_ADMIN_PASSWORD'] = 'correct-password'
    response = Rack::MockRequest.new(web).post('/seed-views/admin',
      'REMOTE_ADDR' => '192.0.2.10',
      input: 'action=check&password=wrong-password',
      'CONTENT_TYPE' => 'application/x-www-form-urlencoded')
    data = JSON.parse(response.body)

    expect(response.status).eq 401
    expect(data['ok']).eq false
  ensure
    ENV['TSV_ADMIN_PASSWORD'] = previous
  end

  would 'run an authorized TSV update check' do
    previous = ENV['TSV_ADMIN_PASSWORD']
    ENV['TSV_ADMIN_PASSWORD'] = 'correct-password'
    result = {
      ok: true,
      action: 'check',
      update_available: true,
      update_count: 2,
      message: 'KR: 최신 버전 / JP: 업데이트 2건'
    }
    stub(BattleCatsRolls::LiveEventsAdmin).check{ result }
    response = Rack::MockRequest.new(web).post('/seed-views/admin',
      'REMOTE_ADDR' => '192.0.2.11',
      input: 'action=check&password=correct-password',
      'CONTENT_TYPE' => 'application/x-www-form-urlencoded')

    expect(response.status).eq 200
    expect(JSON.parse(response.body)).eq(JSON.parse(JSON.dump(result)))
  ensure
    ENV['TSV_ADMIN_PASSWORD'] = previous
    Muack.reset
  end

  would 'skip expanded track result when unsupported' do
    event = BattleCatsRolls::Route.ball_en.events.keys.first
    response = Rack::MockRequest.new(web).get(
      "/expand/result?event=#{event}&rarity_seed=1&slot_seed=2")
    data = JSON.parse(response.body)

    expect(response.status).eq 200
    expect(data['supported']).eq false
    expect(data['available']).eq false
  end

  would 'skip expanded events when unsupported' do
    response = Rack::MockRequest.new(web).get('/expand/events?lang=jp')
    data = JSON.parse(response.body)

    expect(response.status).eq 200
    expect(data['supported']).eq false
    expect(data['lang']).eq 'jp'
    expect(data['events']).eq []
  end
end
