// Category definitions + default domain classification used by the analytics
// engine. Users can override any mapping from the dashboard settings.

import { cleanTagName, isTrackableHost, registrableDomain } from './utils.js';

// `score`: +1 productive, 0 neutral, -1 distracting — feeds the focus score.
export const CATEGORY_DEFS = {
  productivity:  { color: '#34d399', score: 1 },
  reference:     { color: '#22d3ee', score: 1 },
  communication: { color: '#2dd4bf', score: 0 },
  news:          { color: '#60a5fa', score: 0 },
  finance:       { color: '#818cf8', score: 0 },
  shopping:      { color: '#a78bfa', score: -1 },
  social:        { color: '#f472b6', score: -1 },
  entertainment: { color: '#fbbf24', score: -1 },
  other:         { color: '#94a3b8', score: 0 },
};

export const CATEGORY_ORDER = [
  'productivity', 'reference', 'communication', 'news',
  'finance', 'shopping', 'social', 'entertainment', 'other',
];

// Keys should be registrable domains (`openai.com`, not `chat.openai.com`): with the default
// "group subdomains" setting the tracker only ever stores the registrable domain, so a
// subdomain key can never match. The subdomain keys below predate that rule; they still work
// for users who turn grouping off, and `categories.test.js` pins the list so no new ones
// slip in. Google/Microsoft hosts are deliberately absent from the registrable forms:
// google.com is Gmail, Docs and Search at once, so there is no single honest category.
export const DEFAULT_DOMAIN_CATEGORY = {
  // Productivity / dev / tools
  'github.com': 'productivity', 'gitlab.com': 'productivity', 'bitbucket.org': 'productivity',
  'notion.so': 'productivity', 'figma.com': 'productivity', 'trello.com': 'productivity',
  'atlassian.net': 'productivity', 'jira.com': 'productivity', 'asana.com': 'productivity',
  'docs.google.com': 'productivity', 'drive.google.com': 'productivity', 'sheets.google.com': 'productivity',
  'claude.ai': 'productivity', 'chatgpt.com': 'productivity', 'chat.openai.com': 'productivity',
  'overleaf.com': 'productivity', 'codepen.io': 'productivity', 'replit.com': 'productivity',
  'vercel.com': 'productivity', 'netlify.com': 'productivity', 'localhost': 'productivity',
  'openai.com': 'productivity', 'anthropic.com': 'productivity', 'claude.com': 'productivity',
  'perplexity.ai': 'productivity', 'deepseek.com': 'productivity', 'mistral.ai': 'productivity',
  'huggingface.co': 'productivity', 'cursor.com': 'productivity',
  'linear.app': 'productivity', 'airtable.com': 'productivity', 'miro.com': 'productivity',
  'canva.com': 'productivity', 'dropbox.com': 'productivity', 'box.com': 'productivity',
  'evernote.com': 'productivity', 'todoist.com': 'productivity', 'clickup.com': 'productivity',
  'monday.com': 'productivity', 'sharepoint.com': 'productivity', 'zoho.com': 'productivity',
  'bitrix24.ru': 'productivity', 'bitrix24.com': 'productivity',
  'npmjs.com': 'productivity', 'pypi.org': 'productivity', 'docker.com': 'productivity',
  'cloudflare.com': 'productivity', 'digitalocean.com': 'productivity', 'heroku.com': 'productivity',
  'supabase.com': 'productivity', 'jetbrains.com': 'productivity', 'stackblitz.com': 'productivity',
  'codesandbox.io': 'productivity',

  // Reference / learning
  'stackoverflow.com': 'reference', 'stackexchange.com': 'reference', 'developer.mozilla.org': 'reference',
  'wikipedia.org': 'reference', 'medium.com': 'reference', 'coursera.org': 'reference',
  'udemy.com': 'reference', 'khanacademy.org': 'reference', 'w3schools.com': 'reference',
  'geeksforgeeks.org': 'reference', 'arxiv.org': 'reference', 'scholar.google.com': 'reference',
  'mozilla.org': 'reference', 'britannica.com': 'reference', 'wiktionary.org': 'reference',
  'wikimedia.org': 'reference', 'wikihow.com': 'reference', 'wikiwand.com': 'reference',
  'duolingo.com': 'reference', 'edx.org': 'reference', 'brilliant.org': 'reference',
  'codecademy.com': 'reference', 'freecodecamp.org': 'reference', 'leetcode.com': 'reference',
  'hackerrank.com': 'reference', 'kaggle.com': 'reference', 'readthedocs.io': 'reference',
  'dev.to': 'reference', 'css-tricks.com': 'reference', 'smashingmagazine.com': 'reference',
  'baeldung.com': 'reference', 'realpython.com': 'reference', 'tutorialspoint.com': 'reference',
  'deepl.com': 'reference', 'linguee.com': 'reference', 'reverso.net': 'reference',
  'merriam-webster.com': 'reference', 'dictionary.com': 'reference', 'etymonline.com': 'reference',
  'wolframalpha.com': 'reference', 'quizlet.com': 'reference', 'chegg.com': 'reference',
  'nih.gov': 'reference', 'nature.com': 'reference', 'sciencedirect.com': 'reference',
  'jstor.org': 'reference', 'researchgate.net': 'reference', 'academia.edu': 'reference',
  'archive.org': 'reference', 'ted.com': 'reference',
  // es / fr / ru / ar
  'rae.es': 'reference', 'wordreference.com': 'reference', 'larousse.fr': 'reference',
  'cnrtl.fr': 'reference', 'fun-mooc.fr': 'reference', 'habr.com': 'reference',
  'stepik.org': 'reference', 'openedu.ru': 'reference', 'almaany.com': 'reference',
  'edraak.org': 'reference', 'rwaq.org': 'reference',

  // Communication
  'mail.google.com': 'communication', 'gmail.com': 'communication', 'outlook.com': 'communication',
  'outlook.office.com': 'communication', 'slack.com': 'communication', 'discord.com': 'communication',
  'web.whatsapp.com': 'communication', 'whatsapp.com': 'communication', 'telegram.org': 'communication',
  'web.telegram.org': 'communication', 'teams.microsoft.com': 'communication', 'zoom.us': 'communication',
  'meet.google.com': 'communication',
  'proton.me': 'communication', 'protonmail.com': 'communication', 'fastmail.com': 'communication',
  'hey.com': 'communication', 'tuta.com': 'communication', 'tutanota.com': 'communication',
  'mail.com': 'communication', 'gmx.net': 'communication', 'web.de': 'communication',
  'laposte.net': 'communication', 'mail.ru': 'communication',
  'signal.org': 'communication', 'viber.com': 'communication', 'line.me': 'communication',
  'skype.com': 'communication', 'messenger.com': 'communication', 't.me': 'communication',
  'telegram.me': 'communication', 'webex.com': 'communication', 'whereby.com': 'communication',
  'jit.si': 'communication', 'gotomeeting.com': 'communication', 'ringcentral.com': 'communication',

  // News
  'cnn.com': 'news', 'bbc.com': 'news', 'bbc.co.uk': 'news', 'nytimes.com': 'news',
  'theguardian.com': 'news', 'reuters.com': 'news', 'ynet.co.il': 'news', 'walla.co.il': 'news',
  'mako.co.il': 'news', 'haaretz.co.il': 'news', 'calcalist.co.il': 'news', 'n12.co.il': 'news',
  'cnbc.com': 'news', 'bloomberg.com': 'news', 'foxnews.com': 'news', 'nbcnews.com': 'news',
  'apnews.com': 'news', 'washingtonpost.com': 'news', 'wsj.com': 'news', 'ft.com': 'news',
  'economist.com': 'news', 'theatlantic.com': 'news', 'newyorker.com': 'news', 'politico.com': 'news',
  'npr.org': 'news', 'usatoday.com': 'news', 'independent.co.uk': 'news', 'telegraph.co.uk': 'news',
  'dailymail.co.uk': 'news', 'dw.com': 'news', 'france24.com': 'news', 'euronews.com': 'news',
  'axios.com': 'news', 'theverge.com': 'news', 'techcrunch.com': 'news', 'arstechnica.com': 'news',
  'wired.com': 'news', 'ycombinator.com': 'news',
  // he
  'ynetnews.com': 'news', 'timesofisrael.com': 'news', 'jpost.com': 'news', 'ice.co.il': 'news',
  'maariv.co.il': 'news', 'israelhayom.co.il': 'news', 'kan.org.il': 'news', 'sport5.co.il': 'news',
  'one.co.il': 'news', 'themarker.com': 'news', 'globes.co.il': 'news', 'bizportal.co.il': 'news',
  'inn.co.il': 'news', '13tv.co.il': 'news', 'now14.co.il': 'news',
  // es
  'elpais.com': 'news', 'elmundo.es': 'news', 'abc.es': 'news', 'lavanguardia.com': 'news',
  'elconfidencial.com': 'news', '20minutos.es': 'news', 'eldiario.es': 'news', 'marca.com': 'news',
  'as.com': 'news', 'mundodeportivo.com': 'news', 'rtve.es': 'news', 'clarin.com': 'news',
  'lanacion.com.ar': 'news', 'infobae.com': 'news', 'eluniversal.com.mx': 'news', 'milenio.com': 'news',
  'elmostrador.cl': 'news', 'eltiempo.com': 'news', 'semana.com': 'news',
  // fr
  'lemonde.fr': 'news', 'lefigaro.fr': 'news', 'liberation.fr': 'news', 'leparisien.fr': 'news',
  'francetvinfo.fr': 'news', 'franceinfo.fr': 'news', '20minutes.fr': 'news', 'lequipe.fr': 'news',
  'ouest-france.fr': 'news', 'lexpress.fr': 'news', 'lepoint.fr': 'news', 'nouvelobs.com': 'news',
  'mediapart.fr': 'news', 'bfmtv.com': 'news', 'rfi.fr': 'news', 'tf1info.fr': 'news',
  'lesechos.fr': 'news', 'rtbf.be': 'news', 'lesoir.be': 'news', 'lalibre.be': 'news',
  'letemps.ch': 'news', '24heures.ch': 'news', 'lapresse.ca': 'news', 'ledevoir.com': 'news',
  'radio-canada.ca': 'news',
  // ru
  'lenta.ru': 'news', 'rbc.ru': 'news', 'kommersant.ru': 'news', 'ria.ru': 'news',
  'tass.ru': 'news', 'interfax.ru': 'news', 'gazeta.ru': 'news', 'meduza.io': 'news',
  'vedomosti.ru': 'news', 'fontanka.ru': 'news', 'sports.ru': 'news', 'championat.com': 'news',
  // ar
  'aljazeera.com': 'news', 'aljazeera.net': 'news', 'alarabiya.net': 'news', 'skynewsarabia.com': 'news',
  'youm7.com': 'news', 'almasryalyoum.com': 'news', 'elwatannews.com': 'news', 'shorouknews.com': 'news',
  'masrawy.com': 'news', 'akhbarelyom.com': 'news', 'alkhaleej.ae': 'news', 'gulfnews.com': 'news',
  'khaleejtimes.com': 'news', 'thenationalnews.com': 'news', 'arabnews.com': 'news', 'aawsat.com': 'news',
  'hespress.com': 'news', 'independentarabia.com': 'news', 'enabbaladi.net': 'news', 'alhurra.com': 'news',
  'kooora.com': 'news', 'filgoal.com': 'news', 'yallakora.com': 'news',

  // Finance
  'paypal.com': 'finance', 'wise.com': 'finance', 'coinbase.com': 'finance',
  'binance.com': 'finance', 'tradingview.com': 'finance',
  'stripe.com': 'finance', 'revolut.com': 'finance', 'robinhood.com': 'finance', 'etoro.com': 'finance',
  'schwab.com': 'finance', 'fidelity.com': 'finance', 'vanguard.com': 'finance', 'investing.com': 'finance',
  'morningstar.com': 'finance', 'marketwatch.com': 'finance', 'seekingalpha.com': 'finance',
  'kraken.com': 'finance', 'bybit.com': 'finance', 'okx.com': 'finance', 'kucoin.com': 'finance',
  'metamask.io': 'finance', 'coinmarketcap.com': 'finance', 'coingecko.com': 'finance', 'xe.com': 'finance',
  'payoneer.com': 'finance', 'venmo.com': 'finance', 'cash.app': 'finance', 'mercadopago.com': 'finance',
  'chase.com': 'finance', 'bankofamerica.com': 'finance', 'wellsfargo.com': 'finance',
  'americanexpress.com': 'finance', 'capitalone.com': 'finance', 'hsbc.com': 'finance',
  'barclays.co.uk': 'finance', 'lloydsbank.com': 'finance', 'natwest.com': 'finance',
  // he
  'bankhapoalim.co.il': 'finance', 'leumi.co.il': 'finance', 'discountbank.co.il': 'finance',
  'mizrahi-tefahot.co.il': 'finance', 'isracard.co.il': 'finance', 'cal-online.co.il': 'finance',
  'max.co.il': 'finance',
  // es
  'bbva.es': 'finance', 'bbva.mx': 'finance', 'santander.com': 'finance', 'bancosantander.es': 'finance',
  'caixabank.es': 'finance', 'bancsabadell.com': 'finance', 'bancolombia.com': 'finance',
  'banorte.com': 'finance', 'banamex.com': 'finance', 'bancodechile.cl': 'finance',
  'itau.com.br': 'finance', 'bradesco.com.br': 'finance', 'nubank.com.br': 'finance',
  // fr
  'boursorama.com': 'finance', 'creditagricole.fr': 'finance', 'societegenerale.fr': 'finance',
  'labanquepostale.fr': 'finance', 'lcl.fr': 'finance', 'caisse-epargne.fr': 'finance',
  'credit-mutuel.fr': 'finance', 'banquepopulaire.fr': 'finance',
  // ru
  'sberbank.ru': 'finance', 'sber.ru': 'finance', 'tinkoff.ru': 'finance', 'tbank.ru': 'finance',
  'vtb.ru': 'finance', 'alfabank.ru': 'finance',
  // ar
  'alrajhibank.com.sa': 'finance', 'alahli.com': 'finance', 'qnb.com': 'finance', 'nbe.com.eg': 'finance',
  'cibeg.com': 'finance', 'emiratesnbd.com': 'finance', 'mashreqbank.com': 'finance', 'adcb.com': 'finance',

  // Shopping
  'amazon.com': 'shopping', 'ebay.com': 'shopping', 'aliexpress.com': 'shopping',
  'etsy.com': 'shopping', 'walmart.com': 'shopping', 'ksp.co.il': 'shopping', 'zap.co.il': 'shopping',
  'temu.com': 'shopping', 'shein.com': 'shopping', 'ikea.com': 'shopping', 'target.com': 'shopping',
  'bestbuy.com': 'shopping', 'homedepot.com': 'shopping', 'costco.com': 'shopping',
  'shopify.com': 'shopping', 'rakuten.com': 'shopping', 'vinted.com': 'shopping',
  'decathlon.com': 'shopping',
  'amazon.co.uk': 'shopping', 'amazon.de': 'shopping', 'amazon.fr': 'shopping', 'amazon.es': 'shopping',
  'amazon.it': 'shopping', 'amazon.ca': 'shopping', 'amazon.in': 'shopping', 'amazon.co.jp': 'shopping',
  'amazon.com.au': 'shopping', 'amazon.com.mx': 'shopping', 'amazon.com.br': 'shopping',
  'amazon.sa': 'shopping', 'amazon.ae': 'shopping', 'amazon.eg': 'shopping',
  'ebay.co.uk': 'shopping', 'ebay.de': 'shopping', 'ebay.fr': 'shopping', 'ebay.es': 'shopping',
  'ebay.it': 'shopping', 'ebay.com.au': 'shopping', 'aliexpress.ru': 'shopping',
  'zalando.co.uk': 'shopping', 'zalando.de': 'shopping', 'zalando.fr': 'shopping',
  'zalando.es': 'shopping', 'zalando.it': 'shopping',
  // he
  'ivory.co.il': 'shopping', 'bug.co.il': 'shopping', 'shufersal.co.il': 'shopping',
  'rami-levy.co.il': 'shopping', 'super-pharm.co.il': 'shopping', 'castro.com': 'shopping',
  'fox.co.il': 'shopping', 'yad2.co.il': 'shopping', 'wolt.com': 'shopping', '10bis.co.il': 'shopping',
  // es
  'mercadolibre.com': 'shopping', 'mercadolibre.com.ar': 'shopping', 'mercadolibre.com.mx': 'shopping',
  'mercadolibre.cl': 'shopping', 'mercadolibre.com.co': 'shopping', 'mercadolivre.com.br': 'shopping',
  'elcorteingles.es': 'shopping', 'pccomponentes.com': 'shopping', 'wallapop.com': 'shopping',
  'milanuncios.com': 'shopping', 'mediamarkt.es': 'shopping', 'carrefour.es': 'shopping',
  'mercadona.es': 'shopping', 'miravia.es': 'shopping', 'vinted.es': 'shopping',
  'decathlon.es': 'shopping', 'falabella.com': 'shopping', 'liverpool.com.mx': 'shopping',
  'coppel.com': 'shopping', 'walmart.com.mx': 'shopping',
  // fr
  'leboncoin.fr': 'shopping', 'cdiscount.com': 'shopping', 'fnac.com': 'shopping',
  'darty.com': 'shopping', 'boulanger.com': 'shopping', 'carrefour.fr': 'shopping',
  'auchan.fr': 'shopping', 'vinted.fr': 'shopping', 'decathlon.fr': 'shopping',
  'manomano.fr': 'shopping', 'mediamarkt.de': 'shopping',
  // ru
  'avito.ru': 'shopping', 'ozon.ru': 'shopping', 'wildberries.ru': 'shopping', 'dns-shop.ru': 'shopping',
  'citilink.ru': 'shopping', 'mvideo.ru': 'shopping', 'lamoda.ru': 'shopping',
  // ar
  'noon.com': 'shopping', 'jarir.com': 'shopping', 'extra.com': 'shopping', 'namshi.com': 'shopping',
  'ounass.ae': 'shopping', 'btech.com': 'shopping', 'jumia.com.eg': 'shopping', 'dubizzle.com': 'shopping',
  'haraj.com.sa': 'shopping', 'opensooq.com': 'shopping',

  // Social
  'facebook.com': 'social', 'instagram.com': 'social', 'twitter.com': 'social', 'x.com': 'social',
  'tiktok.com': 'social', 'reddit.com': 'social', 'linkedin.com': 'social', 'pinterest.com': 'social',
  'snapchat.com': 'social', 'tumblr.com': 'social', 'threads.net': 'social',
  'threads.com': 'social', 'bsky.app': 'social', 'mastodon.social': 'social', 'flickr.com': 'social',
  'vsco.co': 'social', 'meetup.com': 'social', 'nextdoor.com': 'social', 'tinder.com': 'social',
  'bumble.com': 'social', 'badoo.com': 'social',
  'vk.com': 'social', 'ok.ru': 'social', 'pikabu.ru': 'social', 'livejournal.com': 'social',

  // Entertainment
  'youtube.com': 'entertainment', 'netflix.com': 'entertainment', 'twitch.tv': 'entertainment',
  'spotify.com': 'entertainment', 'open.spotify.com': 'entertainment', 'disneyplus.com': 'entertainment',
  'hulu.com': 'entertainment', 'primevideo.com': 'entertainment', 'soundcloud.com': 'entertainment',
  'imdb.com': 'entertainment', '9gag.com': 'entertainment', 'steampowered.com': 'entertainment',
  'dailymotion.com': 'entertainment', 'vimeo.com': 'entertainment', 'kick.com': 'entertainment',
  'max.com': 'entertainment', 'hbomax.com': 'entertainment', 'crunchyroll.com': 'entertainment',
  'paramountplus.com': 'entertainment', 'peacocktv.com': 'entertainment', 'deezer.com': 'entertainment',
  'tidal.com': 'entertainment', 'bandcamp.com': 'entertainment', 'last.fm': 'entertainment',
  'pandora.com': 'entertainment', 'steamcommunity.com': 'entertainment', 'epicgames.com': 'entertainment',
  'roblox.com': 'entertainment', 'minecraft.net': 'entertainment', 'gog.com': 'entertainment',
  'ea.com': 'entertainment', 'ubisoft.com': 'entertainment', 'battle.net': 'entertainment',
  'blizzard.com': 'entertainment', 'riotgames.com': 'entertainment', 'leagueoflegends.com': 'entertainment',
  'chess.com': 'entertainment', 'lichess.org': 'entertainment', 'itch.io': 'entertainment',
  'imgur.com': 'entertainment', 'giphy.com': 'entertainment', 'knowyourmeme.com': 'entertainment',
  'rottentomatoes.com': 'entertainment', 'letterboxd.com': 'entertainment', 'myanimelist.net': 'entertainment',
  'anilist.co': 'entertainment', 'webtoons.com': 'entertainment', 'wattpad.com': 'entertainment',
  'goodreads.com': 'entertainment', 'ign.com': 'entertainment', 'gamespot.com': 'entertainment',
  'kotaku.com': 'entertainment', 'polygon.com': 'entertainment', 'pcgamer.com': 'entertainment',
  // es / fr
  'atresplayer.com': 'entertainment', 'mitele.es': 'entertainment', 'vix.com': 'entertainment',
  'canalplus.com': 'entertainment', 'mycanal.fr': 'entertainment', 'france.tv': 'entertainment',
  'tf1.fr': 'entertainment', 'tf1plus.fr': 'entertainment', 'arte.tv': 'entertainment',
  'allocine.fr': 'entertainment',
  // ru
  'kinopoisk.ru': 'entertainment', 'ivi.ru': 'entertainment', 'okko.tv': 'entertainment',
  'rutube.ru': 'entertainment', 'premier.one': 'entertainment', 'wink.ru': 'entertainment',
  'more.tv': 'entertainment', 'vkvideo.ru': 'entertainment', 'zvuk.com': 'entertainment',
  // ar
  'mbc.net': 'entertainment', 'anghami.com': 'entertainment', 'rotana.net': 'entertainment',
  'watch.it': 'entertainment',

  // 3.0: about 480 more well-known sites across the six languages' markets. Compiled by hand for this project
  // from general knowledge of popular sites; no third-party list was copied. Released under the project's MIT license.
  // productivity
  '1password.com': 'productivity', 'adobe.com': 'productivity', 'anydesk.com': 'productivity', 'azure.com': 'productivity',
  'basecamp.com': 'productivity', 'bear.app': 'productivity', 'bitwarden.com': 'productivity', 'bolt.new': 'productivity',
  'buildkite.com': 'productivity', 'calendly.com': 'productivity', 'circleci.com': 'productivity', 'coda.io': 'productivity',
  'codewars.com': 'productivity', 'cohere.com': 'productivity', 'craft.do': 'productivity', 'crates.io': 'productivity',
  'dashlane.com': 'productivity', 'datadoghq.com': 'productivity', 'docusign.com': 'productivity', 'doodle.com': 'productivity',
  'draw.io': 'productivity', 'elastic.co': 'productivity', 'elevenlabs.io': 'productivity', 'excalidraw.com': 'productivity',
  'expressvpn.com': 'productivity', 'fly.io': 'productivity', 'framer.com': 'productivity', 'freshworks.com': 'productivity',
  'ghost.org': 'productivity', 'gitbook.com': 'productivity', 'gitkraken.com': 'productivity', 'glitch.com': 'productivity',
  'grafana.com': 'productivity', 'grammarly.com': 'productivity', 'groq.com': 'productivity', 'hellosign.com': 'productivity',
  'hemingwayapp.com': 'productivity', 'hubspot.com': 'productivity', 'icloud.com': 'productivity', 'ifttt.com': 'productivity',
  'insomnia.rest': 'productivity', 'invisionapp.com': 'productivity', 'jotform.com': 'productivity', 'jsfiddle.net': 'productivity',
  'keepassxc.org': 'productivity', 'kubernetes.io': 'productivity', 'languagetool.org': 'productivity', 'lastpass.com': 'productivity',
  'linode.com': 'productivity', 'lmstudio.ai': 'productivity', 'logseq.com': 'productivity', 'loom.com': 'productivity',
  'lovable.dev': 'productivity', 'lucidchart.com': 'productivity', 'make.com': 'productivity', 'maven.org': 'productivity',
  'mega.nz': 'productivity', 'midjourney.com': 'productivity', 'milanote.com': 'productivity', 'mongodb.com': 'productivity',
  'n8n.io': 'productivity', 'newrelic.com': 'productivity', 'nordvpn.com': 'productivity', 'nuget.org': 'productivity',
  'obsidian.md': 'productivity', 'ollama.com': 'productivity', 'packagist.org': 'productivity', 'pandadoc.com': 'productivity',
  'parsec.app': 'productivity', 'pcloud.com': 'productivity', 'photopea.com': 'productivity', 'pipedrive.com': 'productivity',
  'pixlr.com': 'productivity', 'planetscale.com': 'productivity', 'poe.com': 'productivity', 'postman.com': 'productivity',
  'protonvpn.com': 'productivity', 'quillbot.com': 'productivity', 'railway.app': 'productivity', 'redis.io': 'productivity',
  'remnote.com': 'productivity', 'remove.bg': 'productivity', 'render.com': 'productivity', 'replicate.com': 'productivity',
  'roamresearch.com': 'productivity', 'rubygems.org': 'productivity', 'runwayml.com': 'productivity', 'salesforce.com': 'productivity',
  'sentry.io': 'productivity', 'sketch.com': 'productivity', 'smartsheet.com': 'productivity', 'sourcetree.app': 'productivity',
  'splashtop.com': 'productivity', 'squarespace.com': 'productivity', 'storybook.js.org': 'productivity', 'sublimetext.com': 'productivity',
  'surveymonkey.com': 'productivity', 'swagger.io': 'productivity', 'tally.so': 'productivity', 'teamviewer.com': 'productivity',
  'ticktick.com': 'productivity', 'together.ai': 'productivity', 'travis-ci.com': 'productivity', 'typeform.com': 'productivity',
  'v0.dev': 'productivity', 'visualstudio.com': 'productivity', 'vultr.com': 'productivity', 'webflow.com': 'productivity',
  'wetransfer.com': 'productivity', 'whimsical.com': 'productivity', 'wix.com': 'productivity', 'wordpress.com': 'productivity',
  'wrike.com': 'productivity', 'zapier.com': 'productivity', 'zeplin.io': 'productivity',
  // reference
  'accuweather.com': 'reference', 'acm.org': 'reference', 'aeon.co': 'reference', 'angular.dev': 'reference',
  'babbel.com': 'reference', 'bigthink.com': 'reference', 'biorxiv.org': 'reference', 'bmj.com': 'reference',
  'busuu.com': 'reference', 'cambridge.org': 'reference', 'cdc.gov': 'reference', 'cell.com': 'reference',
  'clalit.co.il': 'reference', 'collinsdictionary.com': 'reference', 'desmos.com': 'reference', 'distill.pub': 'reference',
  'forvo.com': 'reference', 'frontiersin.org': 'reference', 'geogebra.org': 'reference', 'go.dev': 'reference',
  'gramota.ru': 'reference', 'gutenberg.org': 'reference', 'hashnode.com': 'reference', 'healthline.com': 'reference',
  'howstuffworks.com': 'reference', 'ieee.org': 'reference', 'ifixit.com': 'reference', 'instructables.com': 'reference',
  'investopedia.com': 'reference', 'italki.com': 'reference', 'javatpoint.com': 'reference', 'kotlinlang.org': 'reference',
  'ldoceonline.com': 'reference', 'le-robert.com': 'reference', 'macmillandictionary.com': 'reference', 'masterclass.com': 'reference',
  'mathsisfun.com': 'reference', 'mathway.com': 'reference', 'mayoclinic.org': 'reference', 'mdpi.com': 'reference',
  'medlineplus.gov': 'reference', 'memrise.com': 'reference', 'milog.co.il': 'reference', 'morfix.co.il': 'reference',
  'nasa.gov': 'reference', 'nationalgeographic.com': 'reference', 'nejm.org': 'reference', 'newscientist.com': 'reference',
  'nextjs.org': 'reference', 'nodejs.org': 'reference', 'openlibrary.org': 'reference', 'openstreetmap.org': 'reference',
  'oxfordlearnersdictionaries.com': 'reference', 'paperswithcode.com': 'reference', 'php.net': 'reference', 'plos.org': 'reference',
  'pluralsight.com': 'reference', 'purplemath.com': 'reference', 'python.org': 'reference', 'react.dev': 'reference',
  'reactjs.org': 'reference', 'ruby-lang.org': 'reference', 'rust-lang.org': 'reference', 'scientificamerican.com': 'reference',
  'scribd.com': 'reference', 'semanticscholar.org': 'reference', 'skillshare.com': 'reference', 'smithsonianmag.com': 'reference',
  'springer.com': 'reference', 'ssrn.com': 'reference', 'studocu.com': 'reference', 'substack.com': 'reference',
  'svelte.dev': 'reference', 'swift.org': 'reference', 'symbolab.com': 'reference', 'tailwindcss.com': 'reference',
  'thelancet.com': 'reference', 'thesaurus.com': 'reference', 'timeanddate.com': 'reference', 'urbandictionary.com': 'reference',
  'vocabulary.com': 'reference', 'vuejs.org': 'reference', 'weather.com': 'reference', 'web.dev': 'reference',
  'webmd.com': 'reference', 'who.int': 'reference', 'wikidata.org': 'reference', 'wikiquote.org': 'reference',
  'wikivoyage.org': 'reference', 'wiley.com': 'reference', 'windy.com': 'reference',
  // communication
  'aol.com': 'communication', 'chanty.com': 'communication', 'dialpad.com': 'communication', 'element.io': 'communication',
  'freshdesk.com': 'communication', 'front.com': 'communication', 'gmx.de': 'communication', 'hotmail.com': 'communication',
  'intercom.com': 'communication', 'jitsi.org': 'communication', 'mailchimp.com': 'communication', 'matrix.org': 'communication',
  'mattermost.com': 'communication', 'rocket.chat': 'communication', 'sendgrid.com': 'communication', 'spikenow.com': 'communication',
  'superhuman.com': 'communication', 'wechat.com': 'communication', 'yandex.com': 'communication', 'yandex.ru': 'communication',
  'zendesk.com': 'communication', 'zoho.eu': 'communication',
  // news
  '9to5google.com': 'news', '9to5mac.com': 'news', 'abc.net.au': 'news', 'aif.ru': 'news',
  'alarab.co.uk': 'news', 'albayan.ae': 'news', 'alquds.co.uk': 'news', 'alwatan.com.sa': 'news',
  'anandtech.com': 'news', 'androidauthority.com': 'news', 'ansa.it': 'news', 'arabi21.com': 'news',
  'asahi.com': 'news', 'bhol.co.il': 'news', 'bild.de': 'news', 'bleacherreport.com': 'news',
  'cbc.ca': 'news', 'cbsnews.com': 'news', 'challenges.fr': 'news', 'chicagotribune.com': 'news',
  'cnet.com': 'news', 'corriere.it': 'news', 'davar1.co.il': 'news', 'elcomercio.pe': 'news',
  'elperiodico.com': 'news', 'emaratalyoum.com': 'news', 'emol.com': 'news', 'engadget.com': 'news',
  'espn.com': 'news', 'expansion.com': 'news', 'express.co.uk': 'news', 'faz.net': 'news',
  'focus.de': 'news', 'gizmodo.com': 'news', 'goal.com': 'news', 'haaretz.com': 'news',
  'hindustantimes.com': 'news', 'huffingtonpost.fr': 'news', 'huffpost.com': 'news', 'i24news.tv': 'news',
  'iz.ru': 'news', 'kikar.co.il': 'news', 'kp.ru': 'news', 'latimes.com': 'news',
  'latribune.fr': 'news', 'lavozdegalicia.es': 'news', 'macrumors.com': 'news', 'marianne.net': 'news',
  'mirror.co.uk': 'news', 'mk.ru': 'news', 'ndtv.com': 'news', 'newsweek.com': 'news',
  'nhk.or.jp': 'news', 'novayagazeta.ru': 'news', 'nypost.com': 'news', 'okaz.com.sa': 'news',
  'publico.es': 'news', 'repubblica.it': 'news', 'rg.ru': 'news', 'sabq.org': 'news',
  'salon.com': 'news', 'scmp.com': 'news', 'sky.com': 'news', 'skysports.com': 'news',
  'slashdot.org': 'news', 'slate.com': 'news', 'smh.com.au': 'news', 'spiegel.de': 'news',
  'sport-express.ru': 'news', 'srugim.co.il': 'news', 'straitstimes.com': 'news', 'sueddeutsche.de': 'news',
  'tagesschau.de': 'news', 'theathletic.com': 'news', 'theglobeandmail.com': 'news', 'thehill.com': 'news',
  'thehindu.com': 'news', 'theregister.com': 'news', 'thetimes.co.uk': 'news', 'time.com': 'news',
  'tomshardware.com': 'news', 'vice.com': 'news', 'vox.com': 'news', 'welt.de': 'news',
  'yomiuri.co.jp': 'news', 'zdnet.com': 'news', 'zeit.de': 'news',
  // finance
  'affirm.com': 'finance', 'afterpay.com': 'finance', 'ally.com': 'finance', 'barrons.com': 'finance',
  'bbva.com': 'finance', 'bit.co.il': 'finance', 'bitstamp.net': 'finance', 'blockchain.com': 'finance',
  'bnpparibas.com': 'finance', 'chime.com': 'finance', 'citi.com': 'finance', 'commerzbank.de': 'finance',
  'creditkarma.com': 'finance', 'crypto.com': 'finance', 'degiro.com': 'finance', 'deutsche-bank.de': 'finance',
  'discover.com': 'finance', 'etrade.com': 'finance', 'fibi.co.il': 'finance', 'fool.com': 'finance',
  'freshbooks.com': 'finance', 'ing.com': 'finance', 'interactivebrokers.com': 'finance', 'intuit.com': 'finance',
  'irs.gov': 'finance', 'klarna.com': 'finance', 'lydia-app.com': 'finance', 'marcus.com': 'finance',
  'moneycontrol.com': 'finance', 'monzo.com': 'finance', 'n26.com': 'finance', 'nasdaq.com': 'finance',
  'nerdwallet.com': 'finance', 'nyse.com': 'finance', 'paybox.co.il': 'finance', 'plus500.com': 'finance',
  'qonto.com': 'finance', 'quickbooks.com': 'finance', 'sofi.com': 'finance', 'tase.co.il': 'finance',
  'trading212.com': 'finance', 'turbotax.com': 'finance', 'usbank.com': 'finance', 'xero.com': 'finance',
  'zacks.com': 'finance', 'zelle.com': 'finance',
  // shopping
  'adidas.com': 'shopping', 'airbnb.com': 'shopping', 'alibaba.com': 'shopping', 'allegro.pl': 'shopping',
  'apple.com': 'shopping', 'asos.com': 'shopping', 'asos.fr': 'shopping', 'banggood.com': 'shopping',
  'bhphotovideo.com': 'shopping', 'bigcommerce.com': 'shopping', 'bol.com': 'shopping', 'booking.com': 'shopping',
  'ceneo.pl': 'shopping', 'chewy.com': 'shopping', 'deliveroo.co.uk': 'shopping', 'dell.com': 'shopping',
  'doordash.com': 'shopping', 'expedia.com': 'shopping', 'flipkart.com': 'shopping', 'gap.com': 'shopping',
  'glovoapp.com': 'shopping', 'grubhub.com': 'shopping', 'hm.com': 'shopping', 'hotels.com': 'shopping',
  'hp.com': 'shopping', 'idealo.de': 'shopping', 'instacart.com': 'shopping', 'jumia.com': 'shopping',
  'just-eat.co.uk': 'shopping', 'kaufland.de': 'shopping', 'kayak.com': 'shopping', 'kohls.com': 'shopping',
  'laredoute.fr': 'shopping', 'lenovo.com': 'shopping', 'leroymerlin.fr': 'shopping', 'lowes.com': 'shopping',
  'macys.com': 'shopping', 'mercari.com': 'shopping', 'myntra.com': 'shopping', 'newegg.com': 'shopping',
  'nike.com': 'shopping', 'nordstrom.com': 'shopping', 'oldnavy.com': 'shopping', 'otto.de': 'shopping',
  'overstock.com': 'shopping', 'petco.com': 'shopping', 'rakuten.co.jp': 'shopping', 'samsung.com': 'shopping',
  'sephora.com': 'shopping', 'skyscanner.net': 'shopping', 'terminalx.com': 'shopping', 'tripadvisor.com': 'shopping',
  'ubereats.com': 'shopping', 'ulta.com': 'shopping', 'uniqlo.com': 'shopping', 'victoriassecret.com': 'shopping',
  'wayfair.com': 'shopping', 'wish.com': 'shopping', 'zara.com': 'shopping', 'zooplus.com': 'shopping',
  // social
  '500px.com': 'social', 'artstation.com': 'social', 'behance.net': 'social', 'deviantart.com': 'social',
  'discord.gg': 'social', 'douban.com': 'social', 'dribbble.com': 'social', 'gab.com': 'social',
  'lemmy.world': 'social', 'mewe.com': 'social', 'quora.com': 'social', 'strava.com': 'social',
  'truthsocial.com': 'social', 'untappd.com': 'social', 'vk.ru': 'social', 'weibo.com': 'social',
  // entertainment
  'audible.com': 'entertainment', 'cellcom.tv': 'entertainment', 'coolmathgames.com': 'entertainment', 'crackle.com': 'entertainment',
  'crazygames.com': 'entertainment', 'criterionchannel.com': 'entertainment', 'curseforge.com': 'entertainment', 'deezer.fr': 'entertainment',
  'eurogamer.net': 'entertainment', 'fandom.com': 'entertainment', 'filmin.es': 'entertainment', 'genius.com': 'entertainment',
  'hot.net.il': 'entertainment', 'humblebundle.com': 'entertainment', 'kongregate.com': 'entertainment', 'metacritic.com': 'entertainment',
  'miniclip.com': 'entertainment', 'moddb.com': 'entertainment', 'molotov.tv': 'entertainment', 'mubi.com': 'entertainment',
  'nexusmods.com': 'entertainment', 'nintendo.com': 'entertainment', 'osn.com': 'entertainment', 'playstation.com': 'entertainment',
  'plex.tv': 'entertainment', 'pluto.tv': 'entertainment', 'poki.com': 'entertainment', 'rumble.com': 'entertainment',
  'setlist.fm': 'entertainment', 'shahid.net': 'entertainment', 'shazam.com': 'entertainment', 'speedrun.com': 'entertainment',
  'start.ru': 'entertainment', 'sting.tv': 'entertainment', 'storytel.com': 'entertainment', 'tubitv.com': 'entertainment',
  'tvtropes.org': 'entertainment', 'xbox.com': 'entertainment', 'yes.co.il': 'entertainment',
};

// ---- one person's categories: the built-in ones, their own, and their scores ----

const CUSTOM_ID = /^c_[0-9a-f]{8}$/;
export const isCustomCategory = (key) => typeof key === 'string' && CUSTOM_ID.test(key);
/** A key that can name a category. One of the person's own may since have been deleted: the table ignores it then. */
export const isCategoryKey = (key) => typeof key === 'string' && (Object.hasOwn(CATEGORY_DEFS, key) || CUSTOM_ID.test(key));
export const newCategoryId = () => `c_${crypto.randomUUID().slice(0, 8)}`;
export const MAX_CUSTOM_CATEGORIES = 30;

const isScore = (v) => v === -1 || v === 0 || v === 1;

/** A stored or received category of the person's own → a clean one, or null. */
export function cleanCategory(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const name = cleanTagName(raw.name);
  if (!name || name !== raw.name || !/^#[0-9a-f]{6}$/i.test(raw.color) || !isScore(raw.score)) return null;
  return { name, color: raw.color, score: raw.score };
}

/** Whether this entry belongs in settings.scoreOverrides ('cat:social' or 'site:example.com' → -1 | 0 | 1). */
export function isScoreOverride(key, value) {
  const at = String(key).indexOf(':');
  const [kind, name] = [String(key).slice(0, at), String(key).slice(at + 1)];
  return isScore(value) && (kind === 'cat' ? isCategoryKey(name) : kind === 'site' && isTrackableHost(name));
}

/** What `categorize` and the statistics work with. Make one with categoryTable(). */
class CategoryTable {
  constructor(map, defs, scores) {
    this.map = map;
    this.defs = defs;
    this.scores = scores;
  }
}

/**
 * The categories in force for these settings.
 * @param {{ categoryMap?: Record<string, string>, customCategories?: Record<string, any>, scoreOverrides?: Record<string, number> }} [settings]
 */
export function categoryTable({ categoryMap = {}, customCategories = {}, scoreOverrides = {} } = {}) {
  /** @type {Record<string, { color: string, score: number, name?: string }>} */
  const defs = {};
  for (const [key, def] of [...Object.entries(CATEGORY_DEFS), ...Object.entries(customCategories)]) {
    defs[key] = Object.hasOwn(scoreOverrides, `cat:${key}`) ? { ...def, score: scoreOverrides[`cat:${key}`] } : def;
  }
  return new CategoryTable(categoryMap, defs, scoreOverrides);
}

/** A table as it is; a bare domain → category map stands for "the built-in categories with these changes". */
const asTable = (cats) => (cats instanceof CategoryTable ? cats : categoryTable({ categoryMap: cats }));

/** Every category to offer in a list: the built-in ones, the person's own by name, and "other" last. */
export function categoryOrder({ customCategories = {} } = {}) {
  const own = Object.keys(customCategories).sort((a, b) => customCategories[a].name.localeCompare(customCategories[b].name));
  return [...CATEGORY_ORDER.slice(0, -1), ...own, 'other'];
}

/**
 * Resolve a domain to a category. Order: user override → exact default →
 * registrable-domain override and default → "other". An override that names a deleted category is ignored.
 * @param {string} domain
 * @param {Record<string, string> | CategoryTable} [cats]
 */
export function categorize(domain, cats = {}) {
  if (!domain) return 'other';
  const { map, defs } = asTable(cats);
  const find = (d) => (Object.hasOwn(map, d) && Object.hasOwn(defs, map[d]) ? map[d]
    : Object.hasOwn(DEFAULT_DOMAIN_CATEGORY, d) ? DEFAULT_DOMAIN_CATEGORY[d] : '');
  return find(domain) || find(registrableDomain(domain)) || 'other';
}

/** Colour and score of a category; "other" for one that no longer exists. */
export function categoryDef(key, cats = {}) {
  const { defs } = asTable(cats);
  return Object.hasOwn(defs, key) ? defs[key] : defs.other;
}

/** +1, 0 or -1 for a site: its own score when it has one, else its category's. */
export function siteScore(domain, cats = {}) {
  const table = asTable(cats);
  for (const d of [domain, registrableDomain(domain)]) {
    if (Object.hasOwn(table.scores, `site:${d}`)) return table.scores[`site:${d}`];
  }
  return categoryDef(categorize(domain, table), table).score;
}

/** Whether nobody has said what this site is: no built-in category and no choice, not even "other". */
export function isUncategorized(domain, cats = {}) {
  const { map } = asTable(cats);
  return categorize(domain, cats) === 'other' && ![domain, registrableDomain(domain)].some((d) => map[d] === 'other');
}

// Words in a site's name that usually say what it is, in the six interface languages (Latin spelling).
// They only make a suggestion to confirm; nothing is classified by them.
const HINTS = /** @type {Array<[string, RegExp]>} */ ([
  ['finance', /^(bank|banco|banque|banca|bankas|pay|finance|finanzas|credit|insurance|seguros|invest|trading|tax|bourse)|(bank|pay|finance|credit)$/],
  ['news', /^(news|noticias|novosti|diario|akhbar)|(news|times|daily|post|herald|gazette|tribune|noticias|novosti)$/],
  ['shopping', /^(shop|store|tienda|boutique|market|mercado|magazin)|(shop|store|tienda|boutique|market|outlet|deals)$/],
  ['reference', /^(wiki|docs?|learn|academy|academia|university|universidad|universite|school|tutorial|course|library|dictionary)|(wiki|pedia|docs|academy|university|school|tutorials?|courses?|library|dictionary)$/],
  ['communication', /^(mail|webmail|chat|meet|messenger)$|(mail|chat|messenger)$/],
  ['entertainment', /^(game|games|juegos|jeux|igry|play|movie|movies|film|films|anime|manga|music|radio|stream)|(games?|gaming|movies?|films?|anime|manga|music|radio|tv|streams?)$/],
]);

/** A category to suggest for an unknown site, from its ending and the words in its name; '' when nothing fits. */
export function suggestCategory(domain) {
  const reg = registrableDomain(domain);
  if (/\.(edu|ac|gov|gob|gouv|mil)(\.[a-z]{2})?$/.test(`.${reg}`) || /\.(edu|ac|gov|gob|gouv)(\.[a-z]{2})$/.test(domain)) return 'reference';
  const words = reg.split('.')[0].split('-');
  for (const [category, pattern] of HINTS) if (words.some((w) => pattern.test(w))) return category;
  return '';
}
