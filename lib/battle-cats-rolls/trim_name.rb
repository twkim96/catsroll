# frozen_string_literal: true

require_relative 'root'

module BattleCatsRolls
  class TrimName < Struct.new(:crystal_ball)
    # rubocop:disable Layout/LineLength, Style/TrailingCommaInArguments
    Fluffs = {
      'en' => Regexp.union(
        /(?: +Rare Cat Capsules?)? Event$/i,
        /(?<!Platinum|Legendary|Legend)(?:'s)? +Capsules?!?$/i,
        /(?: *★)?(?: &)? *(?:Plus|With) Increasing Capsules(?: discount)?!$/i,
        /(?: *★)? *(?:Check|Tap)(?: the)? *(?:banner|info)? for?(?: more)? (?:details|info)(?: on this (?:collab capsules? set|new Uber|special Uberfest))?(?:!|\.)$/i,
        /(?: *★)? *Uber Rare drop rates? UP( for Epicfest)?!$/i,
        /(?: *★)? Now in Epicfest, plus higher Uber drop rate!$/i,
        /(?: *★)? (?:Plus|and),? (?:higher|increased)(?: Uber)?(?: Rare)? drop rates?(?: for Uber Rares?)?(?: Cats)?!$/i,
      ).freeze,
      'tw' => Regexp.union(
        /^超激稀有轉蛋 /,
        / (?:稀有|合作)轉蛋(?:活動)?$/,
        /★?點圖可以看詳細內容喔?(?:！|!!)$/,
        /★?點擊?圖片?確認詳細吧?(?:！！|!!)$/,
        /★?超激出現率大幅上升！$/,
        /★?好康轉蛋活動中！$/,
        /快來獲得心儀的貓咪吧！$/,
      ).freeze,
      'jp' => Regexp.union(
        /レアガチャイベント$/,
        /★(?:コラボガチャの)?詳細はバナー(?:をタップ|から)?!!$/,
        /★おまけアップイベント開催中!!$/,
      ).freeze,
      'kr' => Regexp.union(
        / 뽑기$/,
        / ?(?:★|♡)? ?자세한 내용은 배너를 (?:클릭|탭)!?!? ?(?:★|♡)?$/,
        /★울슈레 확률 지금만 초 UP★$/,
        /(?:★보너스 |☆)?UP 뽑기 개최 중!!?★?$/,
      ).freeze,
      'de' => Regexp.union(
        /^Event: (?:Seltene Katzenkapsel: )?/i,
        /(?: ★)? ?(?:Tippe|Prüfe) (?:(?:auf )?das|für(?: mehr)?|den) (?:Banner ?)?(?:für weitere )?(?:Info(?:s|rmationen)?|für Details)?!!?$/i,
        / ★Für Details tippen!$/i,
        /(?: ★)? ?Mit Riesenkapseln!$/i,
        / Besondere Kapseln mit mächtigen limit. Einheiten!$/i,
      ).freeze,
      'es' => Regexp.union(
        /^Evento de (?:gatobolas raras del? )?/i,
        /(?: ★)? ?¡?Toca para (?:saber más|ver(?: los detalles)?)(?:!|\.)?$/i,
        /(?: ★)? ¡Con bolas colmadas!$/i,
      ).freeze,
      'fr' => Regexp.union(
        /^Évén(?:\.|ement) (Chapsule rare )?/i,
        /(?: ★)? ?(?:Touche(?: la bannière)?|Bannière) pour (?:en savoir )?(?:plus|\+|des)? ?(?:d(?:’|'))?(?:info(?:s|rmations)?)?(?:(?: | )!|\.)?$/i,
        / ?Touche la bannière(?: | )!$/i,
        / ★ Avec des Chapsules à bonus !$/i,
      ).freeze,
      'it' => Regexp.union(
        /^Evento (?:Miaocapsula rara )?/i,
        /(?: ★)? ?Tocca (?:(?:il )?banner ?)?(?:per )?(?:i )?(?:dettagli ?)?(?:(?:più )?info(?:rmazioni)?|saperne di più)?!$/i,
        / (?:★|E) Con capsul(?:e|a) bonus!$/i
      ).freeze,
      'th' => Regexp.union(
        /^(?:อีเวนต์)?(?:กาชา(?:แมวแรร์?)?)?/,
        /(?<=^ฮีโร่โบราณ: )อีเวนต์(?=จิตวิญญาณอัลตร้า$)/,
        /(?: ★)? ?แตะ(?:(?:แบนเนอร์)?(?:เพื่อ)?ดู(?:ข้อมูล)?(?:(?:ได้)?เ(?:ลย|พิ่มเติม))?|(?:เพื่อ)?ดู(?:รายละเอียด|ข้อมูลเลย)(?:ได้ที่แบนเนอร์)?)!?$/,
      ).freeze
    }.freeze
    # rubocop:enable Layout/LineLength,Style/TrailingCommaInArguments

    def trim!
      trim_names!(crystal_ball.gacha)
      trim_names!(crystal_ball.events)
    end

    private

    def trim_names! data, lang=crystal_ball.lang
      fluff = Fluffs[lang]

      data.each_value do |info|
        info['name']&.gsub!(fluff, '')
      end

      # Some gacha/events remain in English so trim as English, too
      trim_names!(data, 'en') if LangUnderEN.member?(lang)
    end
  end
end
