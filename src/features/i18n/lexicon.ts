import type { Code } from './international';
export type Target = Exclude<Code, 'en'>;
const terms =
  'Wholesale|Bulk Order|Football Jersey|Home Jersey|Away Jersey|Third Jersey|Goalkeeper Jersey|Player Version|Fan Version|Retro Jersey|Training Kit|National Team|Club Team|Custom Names and Numbers|Mixed Sizes|Home|Products|Search|Sort by|Next|Previous|Filters|No results|Contact|About|Menu|Close|Load more|Page not found|Size|Quantity|Apply|Clear|Price|Newest|All products|Product details|Related products|Privacy Policy|Supply & Quality|Custom'.split(
    '|',
  );
const rows: Record<Target, string> = {
  es: 'Venta al por mayor|Pedido al por mayor|Camiseta de fútbol|Camiseta local|Camiseta visitante|Tercera camiseta|Camiseta de portero|Versión jugador|Versión aficionado|Camiseta retro|Conjunto de entrenamiento|Selección nacional|Equipo de club|Nombres y números personalizados|Tallas variadas|Inicio|Productos|Buscar|Ordenar por|Siguiente|Anterior|Filtros|Sin resultados|Contacto|Sobre nosotros|Menú|Cerrar|Ver más|Página no encontrada|Talla|Cantidad|Aplicar|Borrar|Precio|Más recientes|Todos los productos|Detalles del producto|Productos relacionados|Política de privacidad|Suministro y calidad|Personalización',
  pt: 'Atacado|Pedido em quantidade|Camisa de futebol|Camisa titular|Camisa reserva|Terceira camisa|Camisa de goleiro|Versão jogador|Versão torcedor|Camisa retrô|Conjunto de treino|Seleção nacional|Time de clube|Nomes e números personalizados|Tamanhos variados|Início|Produtos|Buscar|Ordenar por|Próximo|Anterior|Filtros|Nenhum resultado|Contato|Sobre nós|Menu|Fechar|Carregar mais|Página não encontrada|Tamanho|Quantidade|Aplicar|Limpar|Preço|Mais recentes|Todos os produtos|Detalhes do produto|Produtos relacionados|Política de privacidade|Fornecimento e qualidade|Personalização',
  fr: 'Vente en gros|Commande groupée|Maillot de football|Maillot domicile|Maillot extérieur|Troisième maillot|Maillot de gardien|Version joueur|Version supporter|Maillot rétro|Tenue d’entraînement|Équipe nationale|Équipe de club|Noms et numéros personnalisés|Tailles assorties|Accueil|Produits|Rechercher|Trier par|Suivant|Précédent|Filtres|Aucun résultat|Contact|À propos|Menu|Fermer|Voir plus|Page introuvable|Taille|Quantité|Appliquer|Effacer|Prix|Plus récents|Tous les produits|Détails du produit|Produits associés|Politique de confidentialité|Approvisionnement et qualité|Personnalisation',
  ar: 'البيع بالجملة|طلب بالجملة|قميص كرة قدم|القميص الأساسي|القميص الاحتياطي|القميص الثالث|قميص حارس المرمى|نسخة اللاعبين|نسخة المشجعين|قميص كلاسيكي|طقم التدريب|المنتخب الوطني|فريق النادي|أسماء وأرقام مخصصة|مقاسات متنوعة|الرئيسية|المنتجات|بحث|ترتيب حسب|التالي|السابق|عوامل التصفية|لا توجد نتائج|اتصل بنا|من نحن|القائمة|إغلاق|عرض المزيد|الصفحة غير موجودة|المقاس|الكمية|تطبيق|مسح|السعر|الأحدث|جميع المنتجات|تفاصيل المنتج|منتجات ذات صلة|سياسة الخصوصية|التوريد والجودة|التخصيص',
  de: 'Großhandel|Großbestellung|Fußballtrikot|Heimtrikot|Auswärtstrikot|Drittes Trikot|Torwarttrikot|Spielerversion|Fanversion|Retrotrikot|Trainingsset|Nationalmannschaft|Vereinsmannschaft|Individuelle Namen und Nummern|Gemischte Größen|Startseite|Produkte|Suchen|Sortieren nach|Weiter|Zurück|Filter|Keine Ergebnisse|Kontakt|Über uns|Menü|Schließen|Mehr laden|Seite nicht gefunden|Größe|Menge|Anwenden|Zurücksetzen|Preis|Neueste|Alle Produkte|Produktdetails|Ähnliche Produkte|Datenschutzerklärung|Lieferung und Qualität|Personalisierung',
  it: 'Ingrosso|Ordine all’ingrosso|Maglia da calcio|Maglia da casa|Maglia da trasferta|Terza maglia|Maglia da portiere|Versione giocatore|Versione tifoso|Maglia rétro|Completo da allenamento|Nazionale|Squadra di club|Nomi e numeri personalizzati|Taglie assortite|Home|Prodotti|Cerca|Ordina per|Avanti|Indietro|Filtri|Nessun risultato|Contatti|Chi siamo|Menu|Chiudi|Mostra altro|Pagina non trovata|Taglia|Quantità|Applica|Cancella|Prezzo|Più recenti|Tutti i prodotti|Dettagli prodotto|Prodotti correlati|Informativa sulla privacy|Fornitura e qualità|Personalizzazione',
  nl: 'Groothandel|Grote bestelling|Voetbalshirt|Thuisshirt|Uitshirt|Derde shirt|Keepersshirt|Spelersversie|Fanversie|Retroshirt|Trainingsset|Nationaal team|Clubteam|Eigen namen en nummers|Gemengde maten|Home|Producten|Zoeken|Sorteren op|Volgende|Vorige|Filters|Geen resultaten|Contact|Over ons|Menu|Sluiten|Meer laden|Pagina niet gevonden|Maat|Aantal|Toepassen|Wissen|Prijs|Nieuwste|Alle producten|Productdetails|Gerelateerde producten|Privacybeleid|Levering en kwaliteit|Personalisatie',
};
export function dictionary(code: Target): Record<string, string> {
  const row = rows[code].split('|');
  return Object.fromEntries([...terms.map((term, i) => [term, row[i]]), ['Soccer Jersey', row[2]]]);
}
export const signature: Record<Target, RegExp> = {
  es: /\b(de|para|camiseta|fútbol|con|el|los|pedido|equipo)\b/i,
  pt: /\b(do|para|camisa|futebol|com|em|pedido|time)\b/i,
  fr: /\b(du|pour|maillot|avec|les|des|équipe|commande)\b/i,
  ar: /[\u0621-\u064a]/,
  de: /\b(der|für|mit|das|und|die|von|bestellung)\b|trikot/i,
  it: /\b(di|per|maglia|calcio|con|il|della|ordine)\b/i,
  nl: /\b(voor|van|met|de|het|bestelling)\b|voetbalshirt/i,
};
