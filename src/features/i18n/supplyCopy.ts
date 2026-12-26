import type { Code } from './international';

// Keep these short storefront labels aligned with the four reviewed process photos.
const lines = {
  en: [
    'FXFSource supplies football jerseys and custom teamwear for clubs, retailers and individual buyers. Order one shirt or get wholesale pricing from 10 pieces.',
    'Single jerseys', 'Wholesale from 10', 'Names and numbers', 'International shipping',
    'From production to delivery', 'See how jerseys are sewn, checked and packed for your order.',
    'Jersey sewing', 'Quality inspection', 'Stock preparation', 'Packing and dispatch', 'Explore our supply process',
    'Get the jersey catalog on WhatsApp', 'Ask us for the latest jersey catalog and a quote for your order.', 'Chat on WhatsApp',
  ],
  es: [
    'FXFSource ofrece camisetas de fútbol y equipaciones personalizadas para clubes, tiendas y particulares. Compra una camiseta o accede a precios mayoristas a partir de 10 unidades.',
    'Desde una camiseta', 'Al por mayor desde 10', 'Nombres y números', 'Envíos internacionales',
    'De la producción a la entrega', 'Descubre cómo se cosen, revisan y embalan las camisetas de tu pedido.',
    'Confección', 'Control de calidad', 'Preparación del pedido', 'Embalaje y envío', 'Conoce nuestro proceso',
    'Recibe el catálogo por WhatsApp', 'Pide el catálogo de camisetas y una cotización para tu pedido.', 'Chatea por WhatsApp',
  ],
  pt: [
    'A FXFSource fornece camisas de futebol e uniformes personalizados para clubes, lojistas e torcedores. Compre uma camisa ou aproveite preços de atacado a partir de 10 peças.',
    'A partir de 1 camisa', 'Atacado a partir de 10', 'Nomes e números', 'Envio internacional',
    'Da produção à entrega', 'Veja como as camisas do seu pedido são costuradas, conferidas e embaladas.',
    'Costura', 'Controle de qualidade', 'Separação do pedido', 'Embalagem e envio', 'Conheça nosso processo',
    'Receba o catálogo pelo WhatsApp', 'Peça o catálogo atualizado de camisas e um orçamento para o seu pedido.', 'Conversar pelo WhatsApp',
  ],
  fr: [
    'FXFSource propose des maillots de football et des tenues personnalisées aux clubs, aux revendeurs et aux particuliers. Commandez à l’unité ou profitez des tarifs de gros dès 10 pièces.',
    'Vente à l’unité', 'Tarif de gros dès 10', 'Noms et numéros', 'Livraison internationale',
    'De la confection à la livraison', 'Découvrez comment les maillots de votre commande sont cousus, contrôlés et emballés.',
    'Confection', 'Contrôle qualité', 'Préparation de commande', 'Emballage et expédition', 'Découvrir les étapes',
    'Recevez le catalogue sur WhatsApp', 'Demandez notre dernier catalogue de maillots et un devis pour votre commande.', 'Écrire sur WhatsApp',
  ],
  de: [
    'FXFSource bietet Fußballtrikots und individuell gestaltete Teamkleidung für Vereine, Händler und Privatkunden. Bestellen Sie einzelne Trikots oder profitieren Sie ab 10 Stück von Großhandelspreisen.',
    'Einzelstücke', 'Großhandel ab 10 Stück', 'Namen und Nummern', 'Internationaler Versand',
    'Von der Fertigung bis zur Lieferung', 'Sehen Sie, wie die Trikots für Ihre Bestellung genäht, geprüft und verpackt werden.',
    'Trikots nähen', 'Qualitätskontrolle', 'Kommissionierung', 'Verpackung und Versand', 'Zum Ablauf',
    'Trikotkatalog per WhatsApp', 'Fordern Sie den aktuellen Trikotkatalog und ein Angebot für Ihre Bestellung an.', 'Auf WhatsApp schreiben',
  ],
  it: [
    'FXFSource offre maglie da calcio e divise personalizzate per club, rivenditori e privati. Puoi ordinare una singola maglia o acquistare a prezzi all’ingrosso a partire da 10 pezzi.',
    'Acquisto singolo', 'Ingrosso da 10 pezzi', 'Nomi e numeri', 'Spedizioni internazionali',
    'Dalla produzione alla consegna', 'Scopri come vengono cucite, controllate e imballate le maglie del tuo ordine.',
    'Cucitura', 'Controllo qualità', 'Preparazione ordine', 'Imballaggio e spedizione', 'Scopri tutte le fasi',
    'Ricevi il catalogo su WhatsApp', 'Richiedi il catalogo aggiornato delle maglie e un preventivo per il tuo ordine.', 'Scrivici su WhatsApp',
  ],
  nl: [
    'FXFSource levert voetbalshirts en gepersonaliseerde teamkleding aan clubs, winkeliers en particulieren. Bestel één shirt of profiteer vanaf 10 stuks van groothandelsprijzen.',
    'Per stuk te bestellen', 'Groothandel vanaf 10', 'Namen en nummers', 'Internationale verzending',
    'Van productie tot levering', 'Bekijk hoe de shirts voor je bestelling worden genaaid, gecontroleerd en verpakt.',
    'Shirts naaien', 'Kwaliteitscontrole', 'Bestelling verzamelen', 'Verpakking en verzending', 'Bekijk alle stappen',
    'Ontvang de catalogus via WhatsApp', 'Vraag de nieuwste shirtcatalogus en een offerte voor je bestelling aan.', 'Chat via WhatsApp',
  ],
  pl: [
    'FXFSource oferuje koszulki piłkarskie i personalizowane stroje dla klubów, sklepów i klientów indywidualnych. Zamów jedną koszulkę lub skorzystaj z cen hurtowych od 10 sztuk.',
    'Zakup na sztuki', 'Hurt od 10 sztuk', 'Nazwiska i numery', 'Wysyłka międzynarodowa',
    'Od produkcji po dostawę', 'Zobacz, jak koszulki z Twojego zamówienia są szyte, sprawdzane i pakowane.',
    'Szycie koszulek', 'Kontrola jakości', 'Kompletowanie zamówienia', 'Pakowanie i wysyłka', 'Poznaj cały proces',
    'Odbierz katalog przez WhatsApp', 'Poproś o aktualny katalog koszulek i wycenę zamówienia.', 'Napisz na WhatsApp',
  ],
  ar: [
    'توفر FXFSource قمصان كرة القدم وأطقم الفرق المخصصة للأندية وتجار التجزئة والأفراد. اطلب قميصًا واحدًا أو استفد من أسعار الجملة بدءًا من 10 قطع.',
    'قميص واحد', 'الجملة من 10 قطع', 'الأسماء والأرقام', 'الشحن الدولي',
    'من الإنتاج إلى التسليم', 'تعرّف على كيفية خياطة قمصان طلبك وفحصها وتغليفها.',
    'خياطة القمصان', 'فحص الجودة', 'تجهيز الطلب', 'التغليف والشحن', 'اكتشف مراحل التوريد',
    'احصل على الكتالوج عبر واتساب', 'اطلب أحدث كتالوج للقمصان وعرض سعر لطلبك.', 'راسلنا عبر واتساب',
  ],
} satisfies Record<Code, string[]>;

export const [intro, single, wholesale, printing, shipping, heading, summary, sewing, inspection, stock, dispatch, explore, popupTitle, popupText, popupButton] = lines.en;

export function supplyLabels(code: Code) {
  return lines.en.map((key, index) => [key, lines[code][index]]);
}
