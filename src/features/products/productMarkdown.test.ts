import { describe, expect, it } from 'vitest';
import { productMarkdownExcerpt, renderProductDetailText, renderProductMarkdown, renderTitledProductDetailText, restoreProductTranslation } from './productMarkdown';

describe('automatic product links', () => {
  const product = 'https://www.fxfsource.com/products/slate-jersey';
  const collection = 'https://www.fxfsource.com/collections/national-teams/';
  const options = {
    contextualLinks: [
      { href: product, phrases: ['2026 Slate Jersey', 'Slate (Goalkeeper) Jersey'] },
      { href: collection, phrases: ['national team collection'] },
      { href: 'https://www.fxfsource.com/products/match-shirt', phrases: ['Match Shirt'] },
    ],
  };

  it('links two prose paragraphs without changing wording, formatting or the WhatsApp link', () => {
    const source = '# 2026 Slate Jersey\n\nCompare the **2026 Slate Jersey** and 2026 Slate Jersey.\n\n' +
      'Explore the national team collection.\n\nSee the Match Shirt.\n\n[Ask on WhatsApp](https://wa.me/12025550123).';
    const html = renderProductMarkdown(source, options);
    expect(html).toContain('<h2>2026 Slate Jersey</h2>');
    expect(html).toContain('<strong><a href="' + product + '">2026 Slate Jersey</a></strong> and 2026 Slate Jersey.');
    expect(html).toContain('<a href="' + collection + '">national team collection</a>');
    expect(html).not.toContain('/products/match-shirt');
    expect(html).toContain('<a href="https://wa.me/12025550123">Ask on WhatsApp</a>');
  });

  it('does not retain links, image origin or display options between renders', () => {
    const source = 'Compare 2026 Slate Jersey. [Ask](https://wa.me/12025550123).\n\n![Gallery](/images/media/a.webp)';
    const html = renderProductMarkdown(source, {
      ...options, baseUrl: 'https://images.example.test', resolveLink: () => null,
      displayText: text => text.replace('Compare', 'See'),
    });
    expect(html).toContain('See <a>2026 Slate Jersey</a>');
    expect(html).toContain('https://images.example.test/media/a.webp');
    expect(html).not.toContain('wa.me');
    const next = renderProductMarkdown(source);
    expect(next).toContain('Compare 2026 Slate Jersey.');
    expect(next).toContain('https://wa.me/12025550123');
    expect(next).toContain('src="/images/media/a.webp"');
    expect(next).not.toContain(product);
  });

  it('deduplicates manual same-site links and avoids code and existing anchor text', () => {
    const source = '[Existing](https://fxfsource.com/products/slate-jersey?ref=test).\n\n' +
      '2026 Slate Jersey and `national team collection`.\n\n[Match Shirt](https://example.test/shirt).\n\n' +
      'Browse our NATIONAL TEAM COLLECTION.';
    const html = renderProductMarkdown(source, options);
    expect(html).not.toContain('href="' + product + '"');
    expect(html).toContain('<code>national team collection</code>');
    expect(html).not.toContain('/products/match-shirt');
    expect(html).toContain('<a href="' + collection + '">NATIONAL TEAM COLLECTION</a>');
  });

  it('treats a title containing regular expression punctuation literally', () => {
    const html = renderProductMarkdown('Compare Slate Goalkeeper Jersey with Slate (Goalkeeper) Jersey.', options);
    expect(html).toContain('Compare Slate Goalkeeper Jersey with <a href="' + product + '">Slate (Goalkeeper) Jersey</a>.');
  });

  it('uses an original cross-reference without linking the same words in an unrelated sentence', () => {
    const phrases = [{ href: product, phrases: ['2026 Slate Jersey'] }];
    const source = 'Compare the trim. The 2026 Slate Jersey has a dark collar.\n\nCompare the 2026 Slate Jersey for a darker option.';
    const html = renderProductMarkdown(source, { productReferences: phrases });
    expect(html).toContain('The 2026 Slate Jersey has a dark collar.');
    expect(html).toContain('Compare the <a href="' + product + '">2026 Slate Jersey</a>');
  });

  const youth = 'https://www.fxfsource.com/products/slate-youth-jersey';
  const plain = '2026 Slate Jersey';
  const youthTitle = plain + ' Youth Edition';
  const shorter = { href: product, phrases: [plain] };
  const youthReference = { href: youth, phrases: [youthTitle], titles: [youthTitle] };

  it('keeps the longest unique name even when a shorter legacy product is ranked first', () => {
    const html = renderProductMarkdown('Compare the ' + youthTitle + '.', {
      contextualLinks: [shorter], productReferences: [shorter, youthReference],
    });
    expect(html).toContain('<a href="' + youth + '">' + youthTitle + '</a>');
    expect(html).not.toContain(product);
  });

  it('prefers a real title over another product’s equal-length alias', () => {
    const html = renderProductMarkdown('Compare the ' + plain + '.', {
      contextualLinks: [shorter], productReferences: [shorter, { href: youth, phrases: [plain], titles: [plain] }],
    });
    expect(html).toContain('<a href="' + youth + '">' + plain + '</a>');
    expect(html).not.toContain(product);
  });

  it('still links a standalone, unambiguous alias', () => {
    expect(renderProductMarkdown('Compare the ' + plain + ' for an alternative.', {
      productReferences: [shorter, youthReference],
    })).toContain('<a href="' + product + '">' + plain + '</a>');
  });

  it('checks qualifiers across emphasis boundaries without breaking the formatting', () => {
    const options = { productReferences: [shorter, youthReference] };
    expect(renderProductMarkdown('Compare the **' + plain + '** Youth Edition.', options)).not.toContain('<a ');
    expect(renderProductMarkdown('Compare the **' + youthTitle + '**.', options))
      .toContain('<strong><a href="' + youth + '">' + youthTitle + '</a></strong>');
  });

  it.each([
    plain + ' Youth Edition', plain + ' – Women’s Edition', plain + ' (Long-Sleeve)',
    'Women’s ' + plain, 'Long Sleeve ' + plain, '2026 Unknown Jersey',
  ])('does not guess a shorter or unrelated product from %s', phrase => {
    expect(renderProductMarkdown('Compare the ' + phrase + '.', {
      contextualLinks: [shorter], productReferences: [shorter],
    })).not.toContain('<a ');
  });

  it('skips competing names and blocks a shorter match inside an unavailable unique name', () => {
    const source = 'Compare the ' + youthTitle + '.';
    const competing = { href: product, phrases: [youthTitle], titles: [youthTitle] };
    expect(renderProductMarkdown(source, { productReferences: [shorter, youthReference, competing] })).not.toContain('<a ');
    expect(renderProductMarkdown(source, { productReferences: [shorter], blockedProductReferences: [youthTitle] }))
      .not.toContain('<a ');
  });

  it.each([1, 2, 3, 4, 5, 6])('treats Markdown and HTML h%s as the same commercial boundary', level => {
    const references = { contextualLinks: [shorter], productReferences: [shorter] };
    const compare = 'Compare the ' + plain + '.';
    const html = '#'.repeat(level) + ' Wholesale **Pricing**\n\n';
    const rich = '<h' + level + ' class="title"><em>Wholesale</em>&nbsp;Pricing</h' + level + '>\n\n';
    for (const heading of [html, rich]) {
      expect(renderProductMarkdown(heading + compare, references)).not.toContain('<a ');
      expect(renderProductMarkdown(compare + '\n\n' + heading + compare, references).match(/<a /g)).toHaveLength(1);
    }
  });

  it('emits one terminal period even if the comparison suffix already contains punctuation', () => {
    const productComparison = { href: product, when: 'pale collar', prefix: 'The ', anchor: 'slate jersey', suffix: ' has a navy collar.. ' };
    const html = renderProductMarkdown('This shirt has a pale collar.', { productComparison });
    expect(html).toContain('>slate jersey</a> has a navy collar.</p>');
    expect(html).not.toContain('..');
  });

  it('appends a reviewed comparison only inside the matching description paragraph', () => {
    const productComparison = { href: product, when: 'pale collar', prefix: 'For another option, see the ', anchor: 'dark-collar jersey' };
    expect(renderProductMarkdown('This shirt has a pale collar.', { productComparison }))
      .toContain('This shirt has a pale collar. For another option, see the <a href="' + product + '">dark-collar jersey</a>.');
    expect(renderProductMarkdown('## Shipping\n\nThis shirt has a pale collar.', { productComparison })).not.toContain('<a ');
    expect(renderProductMarkdown('The collar is now gold.', { productComparison })).not.toContain('<a ');
    expect(renderProductMarkdown('This shirt has a pale collar. [Related kit](/products/old-slug).', { productComparison }))
      .not.toContain(product);
  });
});
import { richProductValue, safeProductLink } from './richFormat';
import { pastedMarkdown } from './richPaste';

describe('product rich text', () => {
  it('renders headings, inline styles and semantic lists including checklists', () => {
    const value = richProductValue([
      '# Legacy title', '### Fit', '**Strong** *Italic* ++Underlined++',
      '- [x] **Adult sizes**\n- [x] Youth sizes', '1. First\n2. Second',
      '- Plain bullet', '[Contact](/contact)',
    ].join('\n\n'));
    const html = renderProductMarkdown(value);
    expect(html).toContain('<h2>Legacy title</h2>');
    expect(html).toContain('<h3>Fit</h3>');
    expect(html).toContain('<strong>Strong</strong> <em>Italic</em> <u>Underlined</u>');
    expect(html).toContain('<ul class="fxf-checklist">');
    expect(html).toContain('<li><strong>Adult sizes</strong></li>');
    expect(html).toContain('<ol>');
    expect(html).toContain('<ul>\n<li>Plain bullet</li>');
    expect(html).toContain('<a href="/contact">Contact</a>');
    expect(html).not.toContain('[x]');
    expect(productMarkdownExcerpt(value, 400)).toContain('Strong Italic Underlined Adult sizes');
  });

  it('keeps original plain-text detail lists and legacy Markdown tables', () => {
    expect(renderProductDetailText('**Adult** XS\nYouth 16–28', { checklist: true }))
      .toMatch(/<ul class="fxf-checklist"><li><p><strong>Adult<\/strong> XS/);
    expect(renderProductMarkdown('| Size | Age |\n| --- | --- |\n| S | Adult |')).toContain('<table>');
    expect(renderProductDetailText(richProductValue('An ordinary paragraph.'), { checklist: true }))
      .toBe('<p>An ordinary paragraph.</p>\n');
  });

  it('omits a repeated section title while preserving body text and other headings', () => {
    const titles = ['Shipping and payment', '运输及付款'];
    const value = richProductValue('**Shipping & Payment**\n\n✅ Tracked delivery\n\n### Payment options\n\nPayPal');
    expect(renderTitledProductDetailText(value, titles))
      .toBe('<ul class="fxf-checklist"><li>Tracked delivery</li></ul>\n<h3>Payment options</h3>\n<p>PayPal</p>\n');
    expect(renderTitledProductDetailText('运输及付款\n✓ 提供物流追踪', titles))
      .toMatch(/^<ul class="fxf-checklist"><li><p>提供物流追踪<\/p>\n<\/li><\/ul>$/u);
    expect(renderTitledProductDetailText('## 运输及付款', titles)).toBe('');
    expect(renderTitledProductDetailText('## Shipping options\n\nExpress delivery', titles))
      .toContain('<h2>Shipping options</h2>');
  });

  it('strips unsafe raw HTML and refuses dangerous link targets', () => {
    const html = renderProductMarkdown('<h1 onclick="alert(1)">Safe heading</h1>\n\n<script>sideEffect()</script>\n\n' +
      '<a href="jav&#x61;script:alert(1)">Unsafe link</a> <img src="/images/demo.webp" onerror="alert(1)">');
    expect(html).toContain('<h2>Safe heading</h2>');
    expect(html).toContain('<a>Unsafe link</a>');
    expect(html).toContain('<img src="/images/demo.webp" loading="lazy"');
    expect(html).not.toMatch(/onclick|onerror|javascript|sideEffect|<script|<h1/);
    expect(safeProductLink('javascript:alert(1)')).toBe(false);
    expect(safeProductLink('//external.test/x')).toBe(false);
    expect(safeProductLink('https://example.com/sizes')).toBe(true);
    expect(safeProductLink('/contact')).toBe(true);
  });

  it('accepts translated copy when its original structure is preserved', () => {
    const source = richProductValue('## 规格\n\n- [x] **成人尺码**\n- [x] 儿童尺码');
    const result = restoreProductTranslation(source, '## Specifications\n\n- [x] **Adult sizes**\n- [x] Youth sizes');
    expect(result).toBe(richProductValue('## Specifications\n\n- [x] **Adult sizes**\n- [x] Youth sizes'));
    expect(restoreProductTranslation(source, 'Specifications\n\nAdult sizes')).toBeNull();
  });

  it('deduplicates typed symbols on checklist rows while leaving real headings and paragraphs alone', () => {
    const html = renderProductMarkdown('## Sizing\n\n- [x] ✅ **✓✔** √Adult XS\n- [x] ✔ Youth\n\n### Delivery\n\nA ✓ means confirmed.');
    expect(html).toContain('<h2>Sizing</h2>');
    expect(html).toContain('<ul class="fxf-checklist">');
    expect(html).toContain('<li>Youth');
    expect(html).toContain('<h3>Delivery</h3>');
    expect(html).toContain('A ✓ means confirmed.');
    expect(html).not.toMatch(/[✅✔√]/u);
    expect(renderProductDetailText('✓ Adult\n✅✔ Youth', { checklist: true })).not.toMatch(/[✅✓✔√]/u);
  });

  it('recognizes pasted Markdown and leaves ordinary measurements as plain text', () => {
    const html = pastedMarkdown('## Fit\n\n### Sizes\n**Adult** *Youth*\n\n- XS–4XL\n\n1. PayPal\n2. Wire\n\n[Contact](/contact)', '');
    expect(html).toContain('<h2>Fit</h2>');
    expect(html).toContain('<h3>Sizes</h3>');
    expect(html).toContain('<strong>Adult</strong> <em>Youth</em>');
    expect(html).toContain('<ol>');
    expect(html).toContain('<a href="/contact">Contact</a>');
    expect(pastedMarkdown('Width 1.25 mm\nAdult XS–4XL\n100% Polyester', '')).toBeNull();
    expect(pastedMarkdown('**Plain text**', '<p><strong>Formatted copy</strong></p>')).toBeNull();
  });
});
