type EditorialLink = {
  target: string;
  when: string;
  titleIncludes: string;
  prefix: string;
  anchor: string;
  suffix?: string;
};

// A comparison is shown only while the source paragraph still contains the
// reviewed detail and the same published target still has its defining name.
export const reviewedProductComparisons: Readonly<Partial<Record<string, EditorialLink>>> = {
  prod_8rr84np5qp: {target:'prod_vbehxww7jh', when:'gold sun emblem', titleIncludes:'Dark Sun',
    prefix:'For another gold-sun design on a dark base, compare the ', anchor:'Dark Sun special edition'},
  prod_vbehxww7jh: {target:'prod_bqy8e7jpkx', when:'tonal graphic on a charcoal base', titleIncludes:'Charcoal Mosaic Sun',
    prefix:'The ', anchor:'charcoal mosaic sun jersey', suffix:' uses a silver-gray sun instead of gold.'},
  prod_0evhpgw34b: {target:'prod_ks0afzn0dy', when:'broad chevron across the chest', titleIncludes:'Navy Double Chevron',
    prefix:'Compare the ', anchor:'navy double-chevron jersey', suffix:' for two chest bands on a navy base.'},
  prod_0w8c27w510: {target:'prod_m7pkmq7nmp', when:'vivid blue brushstroke stripes', titleIncludes:'Blue Brushstroke',
    prefix:'The ', anchor:'2026 blue brushstroke jersey', suffix:' offers a later take on the jagged blue stripes.'},
  prod_anmmckn61x: {target:'prod_rwrqtp6jex', when:'cream and powder-blue stripes', titleIncludes:'Anniversary Long Sleeve',
    prefix:'For the cream-and-blue anniversary look in long sleeves, see the ', anchor:'50th Anniversary long-sleeve jersey'},
  prod_rwrqtp6jex: {target:'prod_1mx0hx5ngk', when:'soft blue and cream stripes', titleIncludes:'Cream & Powder Blue',
    prefix:'Compare the ', anchor:'cream-and-powder-blue anniversary jersey', suffix:' for a V-neck take on the same palette.'},
  prod_acwtjva82c: {target:'prod_80mh8tqyca', when:'cropped hem', titleIncludes:'Home Striped Vest',
    prefix:'The ', anchor:'women’s home striped vest', suffix:' offers the home stripes in a sleeveless cut.'},
  prod_0sh4gga2kh: {target:'prod_zr8vkq83d1', when:'electric-blue scrollwork', titleIncludes:'Away Jersey – Blue Swirl',
    prefix:'Compare the ', anchor:'women’s blue-swirl away jersey', suffix:' for a full-length shirt with similar scrollwork.'},
  prod_zr8vkq83d1: {target:'prod_0sh4gga2kh', when:'electric-blue scrollwork', titleIncludes:'Away Crop Top',
    prefix:'The comparable ', anchor:'blue-swirl away crop top', suffix:' uses a shorter cut.'},
  prod_jv7yanv9t1: {target:'prod_sbf8mjy344', when:'white panels and shaded sky-blue stripes', titleIncludes:'Home Fan Jersey',
    prefix:'For another fit in the same home colors, see the ', anchor:'women’s home fan jersey'},
  prod_sbf8mjy344: {target:'prod_btfj5s28ck', when:'shaded sky-blue stripes', titleIncludes:'Home Player Version Jersey',
    prefix:'Compare this fan cut with the ', anchor:'women’s home player-version jersey'},
  prod_2csacw8vyg: {target:'prod_jf6t6hkwz6', when:'sunburst radiates around the crest', titleIncludes:'Pre-Match Sunburst',
    prefix:'The ', anchor:'player-version sunburst shirt', suffix:' is another pre-match take on the chest motif.'},
  prod_y3x13apbt0: {target:'prod_6xr6m5dhzn', when:'white front and center zipper', titleIncludes:'Navy Sky Blue Stripe Full-Zip',
    prefix:'For a darker full-zip option, compare the ', anchor:'navy windbreaker with sky-blue stripes'},
  prod_6xr6m5dhzn: {target:'prod_9mj0k4sg2v', when:'dark blue 2026 Argentina windbreaker', titleIncludes:'Retro Wing Panel',
    prefix:'The ', anchor:'deep-blue retro windbreaker', suffix:' uses angled wing panels in place of the straight sleeve stripes.'},
  prod_9mj0k4sg2v: {target:'prod_4bsj399ake', when:'angled stripes spread across the sleeves', titleIncludes:'White Sky Blue Retro Windbreaker',
    prefix:'For a lighter retro option, see the ', anchor:'white windbreaker with curved sky-blue panels'},
  prod_rr07169sb0: {target:'prod_t0df74sv0x', when:'royal blue runs across the body and long sleeves', titleIncludes:'Royal Blue Away Player',
    prefix:'For a short-sleeve option in the same color, see the ', anchor:'royal-blue away jersey'},
  prod_t0df74sv0x: {target:'prod_rr07169sb0', when:'front, back and short sleeves', titleIncludes:'Away Long Sleeve',
    prefix:'For more sleeve coverage, compare the ', anchor:'royal-blue long-sleeve away jersey'},
  prod_d8qw6hv9bw: {target:'prod_c1v1jq3y7s', when:'gradient center stripe', titleIncludes:'Gradient Stripe 1893',
    prefix:'The ', anchor:'gradient-stripe 1893 home jersey', suffix:' is a short-sleeve alternative with shaded blue bands.'},
  prod_7yr2kzwnyx: {target:'prod_dtwn371vmx', when:'one white stripe runs from collar to hem', titleIncludes:'Single White Stripe',
    prefix:'The ', anchor:'single-white-stripe replica', suffix:' offers a related sky-blue design in short sleeves.'},
  prod_mvqsw2kan4: {target:'prod_7eg8g26q6y', when:'electric-blue abstract artwork', titleIncludes:'Charcoal & Gold',
    prefix:'Compare the ', anchor:'charcoal-and-gold Maradona 10 jersey', suffix:' for a darker number 10 tribute with gold lettering.'},
  prod_7eg8g26q6y: {target:'prod_x6h0gcp13t', when:'charcoal dot pattern', titleIncludes:'Sky Blue Special Edition',
    prefix:'The ', anchor:'sky-blue Maradona 10 edition', suffix:' puts the tribute into the familiar striped palette.'},
};
