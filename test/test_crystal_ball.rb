
require 'pork/auto'
require 'battle-cats-rolls/cat'
require 'battle-cats-rolls/crystal_ball'
require 'battle-cats-rolls/route'

describe BattleCatsRolls::CrystalBall do
  BattleCatsRolls::Route.reload_balls

  def ball
    BattleCatsRolls::Route.ball_en
  end

  would 'show a character hint for a custom pool without a banner or event name' do
    unnamed_pool = { 1 => { 'cats' => [319], 'name' => '' } }
    names = []
    ball.each_gacha_pool(0, pool: unnamed_pool) do |id, name|
      names << [id, name]
    end

    expect(names).eq [[1, '1: (?) Miko Mitama']]
  end

  describe 'loading Miko Mitama' do
    def cat_id
      319
    end

    def cat_name
      'Miko Mitama'
    end

    would '#cats_by_rarity' do
      name = ball.cats_by_rarity.dig(
        BattleCatsRolls::Cat::Uber, cat_id, 'name', 0)

      expect(name).eq cat_name
    end

    would '#cats' do
      name = ball.cats.dig(cat_id, 'name', 0)

      expect(name).eq cat_name
    end
  end
end
