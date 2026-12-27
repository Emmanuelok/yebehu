import json,re
o=[]
for f in ['q-money','q-play','q-world']: o+=json.load(open(f'/home/claude/yb-data/{f}.json'))
W='''petrol-price-floor-1-january-2027 FUEL
ghana-reference-rate-january-2027-below-877 LOANS
inflation-december-2026-range PRICES
food-inflation-december-2026-below-26 FOOD
highest-inflation-region-december-2026 REGION
91-day-tbill-issue-11-january-2027-above-483 T-BILL
one-year-tbill-10-percent-11-january-2027 10%
petrol-floor-below-12-mid-january-2027 FUEL
cedi-weaker-than-12-on-15-january-2027 CEDI
mtn-ghana-share-7-cedis-15-january-2027 SHARES
fidelity-bank-above-ipo-price-15-january-2027 IPO
imf-board-first-pci-review-january-2027 IMF
bank-of-ghana-policy-rate-january-2027 11%
mobile-money-value-december-2026 MOMO
chai-energy-lists-on-gse-january-2027 LISTED
cocoa-world-price-january-2027-6000 COCOA
91-day-tbill-issue-25-january-2027-range T-BILL
best-share-january-2027-six-names SHARES
top-fuel-seller-ghana-2026 PUMPS
gse-composite-index-29-january-2027 INDEX
petrol-price-floor-1-february-2027 FUEL
mtn-voice-share-december-2026 LINES
tomatoes-50-percent-dearer-january-2027 TOMATO
diesel-floor-below-15-mid-february-2027 DIESEL
mtn-ghana-profit-2026 PROFIT
electricity-tariff-april-2027 LIGHTS
ghana-gdp-growth-2026-full-year GROWTH
gcb-dividend-2026-above-1-cedi DIVIDE
cedi-dollar-rate-31-march-2027 CEDI
cocoa-processing-share-price-31-march-2027 WILD
load-shedding-timetable-by-march-2027 DUMSOR
tarkwa-mine-lease-april-2027 GOLD
inflation-back-to-6-percent-by-march-2027 6%
canoe-fishers-exempt-closed-season-2027 CANOES
cocoa-price-light-crop-2027 COCOA
petrol-floor-single-digit-by-june-2027 FUEL
new-gse-listings-first-half-2027 LISTED
ghana-credit-rating-upgrade-by-june-2027 RATING
dollar-13-cedis-before-july-2027 CEDI
gse-index-new-high-by-june-2027 HIGH
first-crypto-licence-ghana-by-june-2027 CRYPTO
mtn-ghana-commercial-5g-when 5G
parliament-approves-ecg-private-operators-june-2027 ECG
cocoa-opening-price-2027-28-at-least-3000 COCOA
gpl-medeama-hearts-3-january-2027 TARKWA
gpl-second-at-halfway-2026-27 SECOND
gpl-matchday-17-goals GOALS
kotoko-beat-holy-stars-3-january-2027 KOTOKO
man-city-spurs-3-january-2027 DERBY
man-utd-out-of-bottom-three-19-january-2027 UNITED
aston-villa-man-utd-16-january-2027 VILLA
semenyo-league-goal-january-2027 SEMENYO
premier-league-lead-8-january-2027 LEAD
caf-champions-league-group-leaders-hold CAF
everton-man-city-carabao-12-january-2027 CUP
uk-afrobeats-number-one-10-january-2027 NO 1
moliy-comfort-top-ten-january-2027 MOLIY
black-star-marathon-2027-ghanaian-winner 42 KM
black-stars-coach-named-by-31-january-2027 COACH
black-stars-next-coach-from-where COACH
ghana-cote-divoire-home-stadium-march-2027 HOME
ghana-cote-divoire-march-2027 STARS
ghana-qualify-afcon-2027 AFCON
black-queens-haiti-world-cup-play-off QUEENS
man-city-arsenal-31-january-2027 BIG ONE
best-african-music-performance-grammy-2027 GRAMMY
eyes-of-ghana-oscar-nomination-2027 OSCAR
ben-imana-oscar-nomination-2027 OSCAR
december-2026-arrivals-ghana DETTY
university-of-ghana-qs-sub-saharan-2027 LEGON
wassce-2027-entries-above-2026 WASSCE
ghana-premier-league-champions-2026-27 TITLE
kotoko-above-hearts-2026-27 RIVALS
super-clash-hearts-kotoko-may-2027 CLASH
ghana-fa-cup-winner-2027 FA CUP
womens-premier-league-champions-2026-27 QUEENS
man-utd-relegated-2026-27 DOWN?
premier-league-champions-2026-27 TITLE
champions-league-winner-2026-27 EUROPE
caf-champions-league-winner-country-2027 AFRICA
ghana-gold-medals-african-games-2027 GOLDS
ghana-medal-world-athletics-2027 MEDAL
ghana-boxing-world-title-2027 BELT
tgma-artiste-of-the-year-2027 TGMA
black-sherif-spotify-ghana-2027 STREAM
aboakyer-2027-first-catch DEER
chale-wote-2027-opening-date CHALE
nsmq-2027-winner NSMQ
girls-school-nsmq-semi-final-2027 GIRLS
wassce-2027-core-maths-pass-rate MATHS
ug-or-ucc-the-rankings-2028 CAMPUS
nigeria-president-2027-winner NIGERIA
nigeria-president-2027-second-round ROUND 2
nigeria-president-2027-turnout TURNOUT
golden-globes-2027-best-drama GLOBES
2026-hotter-than-2024 HOTTEST
nigeria-inflation-december-2026 NAIJA
ghana-passport-rank-january-2027 PASS
gold-average-january-2027 GOLD
brent-oil-average-january-2027 OIL
bitcoin-close-31-january-2027 BTC
accra-kumasi-expressway-sod-january-2027 EXPRESS
constitution-bills-gazette-january-2027 BILLS
parliament-return-date-2027 MPS
ghana-coolest-january-nights-2027 COLD
starship-first-florida-launch-january-2027 LAUNCH
fed-decision-january-2027 FED
bank-of-england-february-2027 POUND
ecb-rate-march-2027 EURO
african-films-oscar-nominations-2027 FILMS
state-of-the-nation-address-2027-date SONA
independence-70-parade-venue GH 70
ghana-hottest-station-march-2027 41 C
gmet-accra-rains-start-2027 RAINS
kenya-inflation-january-2027 KENYA
etihad-first-flight-accra-2027 FLIGHT
dual-citizenship-bill-by-march-2027 DUAL
oscars-2027-best-picture OSCARS
ghana-tourist-arrivals-2026-total VISITS
national-airline-partner-when AIRLINE
ghana-africa-economy-rank-2027 TOP 8
france-president-2027-winner FRANCE
kenya-president-2027-winner KENYA
mid-year-budget-growth-target-2027 BUDGET
ghana-referendum-held-2027 VOTE
ndc-2028-flagbearer-election-date-set NDC
npp-2028-parliamentary-primaries-date-set NPP
ghana-road-tolls-return-september-2027 TOLLS
accra-tema-train-back-june-2027 TRAIN
volivo-bridge-groundbreaking-june-2027 BRIDGE
ofankor-nsawam-road-commissioned-2027 ROAD
artemis-iii-launch-window MOON
openai-gpt-7-release-june-2027 GPT-7
afcfta-ratifications-june-2027 TRADE
ecowas-sahel-agreement-june-2027 SAHEL'''
W=dict(l.split(' ',1) for l in W.split('\n'))
F={'ghana-premier-league-champions-2026-27':100,'bank-of-ghana-policy-rate-january-2027':95,'nigeria-president-2027-winner':92,'gpl-medeama-hearts-3-january-2027':90,'cedi-weaker-than-12-on-15-january-2027':88,'nsmq-2027-winner':86,'tgma-artiste-of-the-year-2027':84,'ghana-qualify-afcon-2027':82,'inflation-december-2026-range':80,'petrol-floor-below-12-mid-january-2027':78,'black-stars-coach-named-by-31-january-2027':76,'cocoa-opening-price-2027-28-at-least-3000':74,'load-shedding-timetable-by-march-2027':72,'ofankor-nsawam-road-commissioned-2027':70,'man-utd-relegated-2026-27':68,'aboakyer-2027-first-catch':66}
DROP={'ghana-december-2026-arrivals','ghana-at-70-parade-venue'}
R={'Football':'Ghana'}
seen=set();out=[]
for q in o:
    s=q['slug']
    if s in DROP or s in seen: continue
    seen.add(s)
    v=q.get('void') or ''
    # one promise everywhere: a cancelled question gives back what you paid
    v=re.sub(r',?\s*with all credits returned,?','',v).replace('Cancelled if','Cancelled, and you get back what you paid, if',1).replace('Cancelled  if','Cancelled, and you get back what you paid, if',1)
    if 'get back what you paid' not in v: v=v.rstrip('. ')+'. You get back what you paid.'
    reg='World' if q['category'] in('World',) else 'Africa' if q['category']=='Africa' else ('World' if re.search(r'premier-league-(lead|champ)|man-|aston|everton|champions-league-winner-2026|semenyo|uk-|globes|oscars-2027|starship|gpt|artemis|2026-hotter',s) and not s.startswith('ghana') else 'Ghana')
    x={'slug':s,'title':q['title'],'short':q['short'],'word':W[s],'kind':q['kind'],'category':q['category'],'tags':q['tags'],'region':reg,'outcomes':q['outcomes'],'closes_at':q['closes_at'],'resolve_by':q['resolve_by'],'source_name':q['source_name'],'source_url':q['source_url'],'rules':q['rules'],'void_rule':v,'why':q.get('why'),'facts':q.get('facts') or [],'early':('It can settle early, as soon as the source shows the answer.' if q.get('early') else None),'start_reason':q.get('start_reason'),'featured':F.get(s,0)}
    assert abs(sum(a['start'] for a in x['outcomes'])-100)<1 or x['kind']=='binary',s
    fx=lambda t:t.replace("'",'’') if isinstance(t,str) else t
    for k in ('title','short','source_name','rules','void_rule','why','start_reason'): x[k]=fx(x[k])
    x['outcomes']=[{**a,'label':fx(a['label'])} for a in x['outcomes']]; x['facts']=[{**a,'t':fx(a['t'])} for a in x['facts']]
    out.append(x)
json.dump(out,open('/home/claude/app/data/questions.json','w'),ensure_ascii=False,separators=(',',':'))
print(len(out),set(q['category'] for q in out)); print([q['void_rule'] for q in out[:4]]); print(max(len(q['word']) for q in out)); print([ (q['slug'],q['early']) for q in out if q['early']][:3])
# The plainer short names chosen on Dec 27, 2026.
p={r['slug']:r for r in json.load(open('/home/claude/app/data/plain.json'))};q=json.load(open('/home/claude/app/data/questions.json'))
for x in q:
    for k in('short','title'):
        if k in p.get(x['slug'],{}): x[k]=p[x['slug']][k][1]
json.dump(q,open('/home/claude/app/data/questions.json','w'),ensure_ascii=False,separators=(',',':'))
