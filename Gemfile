
source 'https://rubygems.org'

gem 'base64' # stdlib

gem 'jellyfish', '>=1.5.0'
gem 'tilt'
gem 'rack', ENV['RACK_VERSION']
gem 'promise_pool'
gem 'net-http-persistent'

group :server do
  # Pick one for server
  gem 'yahns'
  gem 'raindrops'

  gem 'puma'
end

group :cache do
  # Pick one for caching
  gem 'dalli'
  gem 'lru_redux'
end

group :test do
  gem 'rake'
  gem 'pork', '>=2.1.1'
  gem 'muack'
  gem 'nokogiri'
end
