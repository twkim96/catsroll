
# Test the following edge cases:

## Found cats and upstream integration

검색/표시 소유권은 [Multi 문서](multi-track-local-plan.md#upstream-and-fork-boundaries)에 둔다.
기존 Ruby 테스트는 `battle-cats-rolls/server`를 미리 불러 포크 확장이 적용된 상태에서 실행한다.
임시 worktree에 로컬 `.ruby-version`이 없으면 원래 프로젝트와 같은 Ruby를 명시해 실행한다.
`test_gpt_results.rb`는 `test_gpt_mcp.rb`와 별도 Ruby 프로세스로 실행한다.
두 파일을 한 프로세스에 합치면 익명 공유 속도 제한 상태가 누적될 수 있다.

`test_found_cats.cjs`는 같은 실제 풀에서 서버의 최대 5개 검색과 기기 계산의
한 줄 표시·보조 검색, 모드 전환 시 멀티 안내 중복 방지, Multi 목표/자동 목록 분리를 확인한다.
선택 대상 없는 기기 연산 URL의 최초 로딩·새로고침과 Find next의 추가/제거·5종 유지도
검사한다. 회귀 입력은 합성 시드를 쓰며 사용자 시드 기록을 저장하지 않는다.
별도로 실행한 로컬 서버와 아래 Playwright 환경을 사용한다.

    CATSROLL_TEST_URL=http://127.0.0.1:17867 node test/test_found_cats.cjs

### 기존 검사에서 남은 차이

아래 항목은 각각 해당 변경 전 기준에서도 재현된다. 변경 범위 검사의 통과와
구분하며, 기존 assertion과 계약 스냅샷을 그대로 유지한다.

- `test_local_web.rb`: custom gacha의 시리즈 필터가 전체 목록을 반환하는 사례,
  Multi Find 적용 UI의 이전 소스 문자열을 기대하는 사례.
- `test_gpt_browser.cjs`: 공유 메시지의 짧은 후속 문구를 기대하지만 전체 결과 문구가
  전달되는 차이. 새 목록 분리는 `test_found_cats.cjs`에서 같은 모의 호스트로 별도 확인한다.
- `test_gpt_mcp.rb`의 일정 목록과 `test_gpt_mcp_contract.rb`의 고정 카탈로그 응답은
  추가 뽑기 적용 전 `28316e40` 사본에서도 같은 단언이 실패했다. 새 모드의 입력과 링크는
  `test_gpt_site_links.cjs`에서 두 호스트의 실제 공유 코덱으로 확인한다.
- `test_gpt_recommendations.rb`: 캐릭터 669에 일반 본능이 없고 878이 한국 데이터에 없다고
  가정하는 두 기대값이 현재 데이터와 다르다. `be4ec21d` 전체 임시 복원에서도 2개 실패를
  재현했으며, 이번 문서·검색 수정의 회귀와 구분한다.
- 서버 시작의 `/warmup`에서 `view/.erb`를 찾지 못하는 로그도 병합 전 코드에서
  재현된다. 일반 화면·Multi·GPT 응답 확인과 warmup 성공은 구분한다.

## Event filters

The fork keeps neutral button defaults in `view/local_styles.erb`, separate from
upstream Tacit's submit-button theme. Check actual foreground/background contrast
for single and Multi series filters, and selected/unselected Find targets after
upstream CSS changes. `test_web_controls.cjs` exercises these controls and confirms
that turning plan mode off hides its message without discarding marks or routes.
Run with the same Playwright environment used by [GPT browser checks](gpt-plugin.md).

`test_recent_seeds_client.cjs` uses the running local server and production pools
and engines. It checks client submission/reload, Multi result advance and exact
restoration of seed + Last, first results, R/G/RG branches, next positions and
share inputs. Known Last 0 and different Last values for the same seed remain
separate records. The v1 storage key/container, legacy arrays/pins and four-link
limit remain supported. The list displays seed numbers and keeps Last internally.
A text-sized outline star sits to the left of each seed;
long-pressing the seed or clicking the small star toggles the single yellow pinned star.
Selecting another clears the previous pin. The star's hit area stays at the icon size;
the surrounding seed link retains normal navigation. Pinning no longer darkens the row.
Links preserve
the current ordinary/Multi screen. Legacy seed-only links show “Last 미확인”
in a tooltip and on the opened screen, with no inherited Last; calculation and sharing stay pending until the user
confirms Last explicitly (0 only when there is no previous result) using the
ordinary Last roll control or Multi Apply.
Full links preserve known Last for ordinary pages and new tabs. In ordinary
device mode, history links follow the active Region and banner after a region
change or browser back/forward. Temporary shared Multi and GPT sessions
preserve personal history/settings.

Run against the existing opt-in server from [GPT browser checks](gpt-plugin.md),
without restarting it, using its Playwright environment:

    CATSROLL_TEST_URL=http://127.0.0.1:17867 node test/test_recent_seeds_client.cjs

`test_track_client_race.cjs` delays actual pool delivery while using the shared
engine/renderer. It first checks that turning client computation on from a server
result and recalculating keeps the usage notes below a single result table.
Direct client-mode navigation also works when no usage notes are present:
the initial simulator introduction and help paragraph disappear after a successful
calculation, while a seedless page retains them.
It reverses two request completions and checks late errors,
missing pools, input edits, seedless navigation, region lists, popstate and
pagehide/BFCache. A new request removes the old clickable table; only its current
generation can render or update status. Editing during a region-list fetch
cancels that selection and restores the matching prior region/menu. BFCache
retains unsubmitted form edits without displaying an old result as current.
Run with `CATSROLL_TEST_URL` pointing at the local web server and the same
Playwright environment as the other browser checks.
It also checks actual roll-link clicks and blank-cell clicks in server/client modes:
links navigate without selecting the containing track cell; clicking the cell still selects it.
`test_web_controls.cjs` covers the upstream advanced form/talent filters and retains
the existing single/Multi control contrast checks after upstream stylesheet updates.
It also switches the cat information page between seconds/frames and range/frame,
checking rendered units and preservation of the other unit selection.
The MCP schedule pagination check follows `nextOffset` to the end instead of
assuming the current event data fits exactly two pages.

* With Banner at its default, the local series filter shows all dated events
  from any selected series, without pagination.
* Without a local series filter, the default Banner keeps the ordinary event
  menu; a selected Banner uses the upstream Banner filter and pagination.
* Multiple local series and the selected Banner use OR. For example, choosing
  Galaxy Gals in the local filter and The Dynamites in Banner shows both series.
* If neither selection has events, show an empty menu. Verify this with a
  nonzero seed in server and client compute modes; controls that require an
  event pool stay hidden until a matching event is available.
* Changing either filter drops an event outside both selections while keeping
  both filter selections. `Customize...` remains available.
* In client compute mode, changing Banner rebuilds the event menu and preserves
  client computation. Region changes with active filters rebuild the menus too.

For upstream web tests in this fork, preload `battle-cats-rolls/server` so local
Route/View extensions are installed. Example for event pagination and Banner:

    PORK_TEST=test/test_web.rb:46 bundle exec ruby -EUTF-8 -Ilib:test -rbattle-cats-rolls/server test/test_web.rb

## Seeker

* time ./Seeker 8.6 6970 2500 500 30 25 29 11 1 2 22 2 9 2 18 2 19 2 2 2 4 2 1 3 12 2 21 2 8
  * 4161166321 and 3390737708
* time ./Seeker 8.6 6970 2500 500 30 25 29 11 1 2 9 2 12 2 22 2 14 2 18 2 14 2 3 2 2 2 20 2 4
  * 3890432974 and 3404232429
* time ./Seeker 8.6 6970 2500 500 30 25 29 11 1 2 18 2 14 2 3 2 2 2 20 2 4 2 6 2 1 3 14 3 0
  * The first cat is a re-rolled cat!
  * It should be 2539156964 and 562408774
* Picking an invalid event
* Check 2160402177
* 3112486085 is a very nice testing seed

## Tracking

* Existing dupes can cause more dupes, see this for bouncing around:
  https://bc.godfat.org/?seed=2263031574&event=2019-11-27_377&pick=5AR
  https://bc.godfat.org/?seed=59690635&event=2026-09-18_1062&pick=8AX (more)
* A lot of dupes in a row:
  * 2: https://bc.godfat.org/?seed=2458231674&event=2019-07-18_391&pick=4AX
  * 2: https://bc.godfat.org/?seed=2116007321&event=2019-07-21_391&pick=1AG
  * 3: https://bc.godfat.org/?seed=1773704064&event=2020-12-11_563&lang=jp&pick=3AR
  * 3: https://bc.godfat.org/?seed=1773704064&event=2020-12-11_563&lang=jp&pick=6BR
  * 4: https://bc.godfat.org/?seed=4229260466&last=496&event=2020-12-11_563&lang=jp&pick=5BR
  * 4: https://bc.godfat.org/?seed=1204266455&last=562&event=2020-12-11_563&lang=jp&pick=4AR
  * 5: https://bc.godfat.org/?seed=4275004160&event=2020-12-11_563&lang=jp&pick=5AR
  * 5: https://bc.godfat.org/?seed=2810505815&event=2020-12-11_563&lang=jp&pick=4BR
  * 10: https://bc.godfat.org/?seed=43945319&event=2025-05-23_985&lang=jp&pick=2AR
  * 2 into R: https://bc.godfat.org/?seed=3322538705&event=2020-12-11_563&lang=jp&pick=8AR
* Tracks from both sides can attempt to reroll the same cat:
  https://bc.godfat.org/?seed=3785770978&event=2020-03-20_414&pick=10AX#N10A
* Picking cannot reach from the beginning:
  * https://bc.godfat.org/?seed=3419147157&event=2019-07-21_391&pick=44AX#N44A
  * https://bc.godfat.org/?seed=3419147157&event=2019-07-21_391&pick=44AGX#N44A
* This can see picking A and B are passing each other:
  https://bc.godfat.org/?seed=2390649859&event=2019-06-06_318
* Highlight partial cell for the part which will be rolled:
  * https://bc.godfat.org/?seed=650315141&last=50&event=2020-09-11_433&pick=2BGX#N2B
  * https://bc.godfat.org/?seed=3626964723&last=49&event=2020-09-11_433&pick=2BGX#N2B

## Customize gacha

* Non-existing BCEN gacha
  https://bc.godfat.org/?seed=1&event=custom&custom=2&details=true
* 70% ケリ姫スイーツ
  https://bc.godfat.org/?seed=1&event=custom&custom=2&lang=jp&details=true
* 50% Merc Storia with only Wyvern
  https://bc.godfat.org/?seed=1&event=custom&custom=13&details=true
* No event data for BCJP
  https://bc.godfat.org/?seed=1&event=custom&custom=13&lang=jp&details=true
* 85% Crash Fever, but it's 蛋黃人軍團
  https://bc.godfat.org/?seed=1&event=custom&custom=196&lang=tw&details=true
* No event data, non-existing BCTW gacha, but shows some cats
  https://bc.godfat.org/?seed=1&event=custom&custom=390&lang=tw&details=true
* Try to change rates around and see if selection can be preserved
  https://bc.godfat.org/?seed=1&event=custom&custom=2&rate=predicted
* This shouldn't have legend rate:
  https://bc.godfat.org/?seed=1&event=custom&custom=328&rate=predicted&details=true
  Neither should this:
  https://bc.godfat.org/?seed=1&event=custom&custom=355&rate=predicted&details=true

## Stats

* Heavy Assault C.A.T.: Talent massive damage
  https://bc.godfat.org/cats/15
* Awakened Bahamut Cat: Multi area attacks. Talents showing explosion and
  highlighting on Speed, DPS sum, Damage sum, but not individual Damage.
  https://bc.godfat.org/cats/26
* Ultra Delinquent Cat: Strengthen at 67% Health
  https://bc.godfat.org/cats/32
* Apple Cat: Single single attack and single area attack:
  https://bc.godfat.org/cats/40
* Luxury Bath Cat: Talent highlight Knockback ability but not the value,
  because this is unlocking the ability not improving the value.
  https://bc.godfat.org/cats/41
* Ice Crystal Cat: Ultra talent to augment specialization and highlight
  the Strengthen ability without highlighting its value.
  https://bc.godfat.org/cats/43
* Catasaurus: Talent highlight critical value because it's improving it.
  Effect not highlighted because it's not unlocking it.
  https://bc.godfat.org/cats/47
* Sanzo Cat: Talent highlight the slow duration, improving 1.2s rather than
  1.0s because treasure multiplier is applied on that.
  https://bc.godfat.org/cats/51
* Immortal Keiji: Wave triggered effect highlighted in ultra talent.
  DPS/Damage sum highlighted the same as well, but DPS/Damage are highlighted
  with regular talents because that's improved by regular talents. If
  `sum_no_wave` option is used, don't highlight in ultra because then it's
  not accounted after all.
  https://bc.godfat.org/cats/73
  https://bc.godfat.org/cats/73?sum_no_wave=true
* God-Emperor Kamukura: Talent resistant
  https://bc.godfat.org/cats/87
* Crazed Titan Cat: Health should be 52200
  https://bc.godfat.org/cats/100
* Ultra Kasa Jizo: Both true form and ultra form are augmented with talents
  https://bc.godfat.org/cats/138
* Immortal Kenshin: Talent specialization for both true and ultra form
  https://bc.godfat.org/cats/159
* Master of the Pacific: Talent with built-in specialization
  https://bc.godfat.org/cats/175
* Metal Cat: Metal and max level is 20:
  https://bc.godfat.org/cats/201
* Li'l Mohawk Cat: Talent highlight Critical strike, not the value, because
  this is unlocking the ability, not improving it. The effect is also
  highlighted because it's added with the talent.
  https://bc.godfat.org/cats/210
* Li'l Macho Legs Cat: Talent highlight Knockback value, not Knockback itself,
  because this is improving the value, not unlocking the ability.
  https://bc.godfat.org/cats/246
* Almighty Anubis: Ultra highlighted: Production cost, Attack cooldown/cycle,
  Push duration, DPS sum, DPS, Break shield effect and ability. Damage sum
  and Damage should be highlighted by regular talents with increased damage.
  https://bc.godfat.org/cats/259
* Almighty Aphrodite: A lot of Resistance, each with its row because values
  can be different for them.
  https://bc.godfat.org/cats/260
* Akuma Hayabusa: Talent strong
  https://bc.godfat.org/cats/262
* Almighty Ganesha: Talent highlighting Strengthen value
  https://bc.godfat.org/cats/273
* Sea Maiden Ruri: Multi single attacks:
  https://bc.godfat.org/cats/336
* Iron wall: Immune to bosswave:
  https://bc.godfat.org/cats/340?lang=jp
* Hermit Cat: Multi 100% wave:
  https://bc.godfat.org/cats/353
* Volley Cat: Long range single attack:
  https://bc.godfat.org/cats/380
* Glass Cat: Kamikaze does not have DPS:
  https://bc.godfat.org/cats/383
* Neo Backhoe Cat: 50% surge and 15% critical
  https://bc.godfat.org/cats/447
* Wonder MOMOCO: First strike wave and stop effect:
  https://bc.godfat.org/cats/456
* Nameless Eyewaltz CC: No increased damage talent yet DPS (sum) should be
  highlighted by Savage Blow because it does increase the DPS. Do not
  highlight if `dps_no_critical` is used though, because then it should not
  account Savage Blow.
  https://bc.godfat.org/cats/507
  https://bc.godfat.org/cats/507?dps_no_critical=true
* Ken: Third strike effect with all range:
  https://bc.godfat.org/cats/518
* Almighty Hades: Talent with built-in specialization
  https://bc.godfat.org/cats/535
* Kyosaka Nanaho: Second strike critical effect:
  https://bc.godfat.org/cats/545
* Fabulous Pasalan: Level 8 surge
  https://bc.godfat.org/cats/565
* Gacha Cat: Should be capped at level=50 and health is 153000
  https://bc.godfat.org/cats/559?level=100
* Mighty Aegis Garu: Short omni strike and mini-wave:
  https://bc.godfat.org/cats/586
* Emperor Cat: A lot of control effects:
  https://bc.godfat.org/cats/587
* Shampoo (Cat): Multi 50% mini wave:
  https://bc.godfat.org/cats/600
* Fabled Adventure Girl Kanna: First strike surge effect and various ranges:
  https://bc.godfat.org/cats/608
* Awakened Doron: Kamikaze with surge
  https://bc.godfat.org/cats/614
* Iz the Dancer of Grief: A lot of abilities:
  https://bc.godfat.org/cats/658
* Chronos the Bride: Long range and mini-wave:
  https://bc.godfat.org/cats/662
* Goddess of Light Sirius: Complex attack timing:
  https://bc.godfat.org/cats/687
* Child of Destiny Phono: Very narrow max DPS area:
  https://bc.godfat.org/cats/691
* Trash Cat: BCEN exclusive should have animation and DPS data:
  https://bc.godfat.org/cats/741
* Celestial Child Luna: Explosion
  https://bc.godfat.org/cats/780
* こねこ: Wave + Surge + Explosion
  https://bc.godfat.org/cats/784?lang=jp
* 覚醒のネコムート: Talent explosion
  https://bc.godfat.org/cats/26?lang=jp
