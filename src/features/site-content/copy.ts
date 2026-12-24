import { displayFxfBrand } from './brand.ts';
import type { StoreLocale } from '../i18n/locale';

function revisedCopy(label: string, en: string, zh: string, max: number, previousEn: string, previousZh = zh, olderEn?: string) {
  return { label, en, zh, max, supplyTeamRevision: true, olderEn, legacyDefault: { en: previousEn, 'zh-CN': previousZh } };
}

function aboutCardCopy(label: string, en: string, zh: string, max: number, legacyEn: string, legacyZh = zh, olderEn?: string) {
  return { label, en, zh, max, aboutCardsRevision: true, olderEn, legacyDefault: { en: legacyEn, 'zh-CN': legacyZh } };
}

function factoryCopy(label: string, en: string, zh: string, max: number, legacyEn: string, legacyZh = zh, olderEn?: string) {
  return { label, en, zh, max, factoryContentRevision: true, olderEn, legacyDefault: { en: legacyEn, 'zh-CN': legacyZh } };
}

function orderFlowCopy(label: string, en: string, zh: string, max: number, legacyDefaults: Record<StoreLocale, readonly string[]>) {
  return { label, en, zh, max, orderFlowLegacyDefaults: legacyDefaults };
}

function procurementCopy(label: string, en: string, zh: string, max: number, previous: string) {
  return { label, en, zh, max, previousEnglishProcurementCopy: previous };
}

export const siteSections = {
  global: {
    label: "菜单与页脚", url: "/",
    fields: {
      navHome: { label: "首页菜单", en: "Home", zh: "首页", max: 120 },
      navProducts: { label: "产品菜单", en: "Products", zh: "产品", max: 120 },
      navFactory: { label: "供应与质量菜单", en: "Supply & Quality", zh: "供应与质量", max: 120 },
      navAbout: { label: "关于我们菜单", en: "About Us", zh: "关于我们", max: 120 },
      navContact: { label: "联系我们菜单", en: "Contact", zh: "联系我们", max: 120 },
      footer: { label: "页脚介绍", en: "Browse football jerseys for personal orders, teams, and wholesale inquiries.", zh: "浏览足球球衣，咨询个人购买、球队采购与批量报价。", max: 600 },
    },
  },
  home: {
    label: "首页", url: "/", image: "首页首屏图",
    fields: {
      seoTitle: { label: "SEO 标题", en: "Football Jerseys for Retail, Teams and Wholesale", zh: "足球球衣 · 零售、球队与批量采购", max: 120 },
      seoDescription: procurementCopy("SEO 描述", "Browse football jerseys for retailers, clubs and teams. Compare quantity prices and send your size mix or custom teamwear brief to FXF on WhatsApp.", "浏览足球球衣，咨询个人购买、球队采购、批量报价和定制。", 160, "Browse football jerseys for individuals, teams, and wholesale orders. Request a quote on WhatsApp."),
      eyebrow: { label: "首屏小标题", en: "FXF Teamwear", zh: "足球球衣", max: 120 },
      heroTitle: { label: "首屏标题上行", en: "Soccer Jerseys", zh: "为个人与球队", max: 120 },
      heroAccent: { label: "首屏标题下行", en: "for Players & Teams", zh: "挑选足球球衣", max: 120 },
      heroIntro: procurementCopy("首屏介绍", "FXF supplies football jerseys for retailers, clubs and group buyers. Browse styles and quantity prices, or send a custom teamwear brief. Share product links, quantities by size and your destination on WhatsApp for a quote.", "浏览个人购买、球队用服和批量采购款式，告诉我们你需要的款式与尺码。", 600, "Football jerseys for individuals, clubs, retailers and wholesale buyers. Flexible order quantities, custom printing and international shipping to support your business needs."),
      heroAlt: { label: "首屏图片 Alt", en: "Teal and white football jersey design samples", zh: "青绿与白色足球球衣设计样品", max: 120 },
      browseCta: { label: "浏览按钮", en: "Browse jerseys", zh: "浏览球衣", max: 120 },
      quoteCta: { label: "询价按钮", en: "Ask on WhatsApp", zh: "WhatsApp 询价", max: 120 },
      featuredTitle: { label: "精选球衣标题", en: "Featured jerseys", zh: "精选球衣", max: 120 },
      featuredLink: { label: "精选球衣按钮", en: "View the catalog", zh: "查看目录", max: 120 },
      categoryTitle: { label: "分类区标题", en: "Shop by category", zh: "按分类浏览", max: 120 },
      categoryLink: { label: "分类区按钮", en: "View all jerseys", zh: "全部球衣", max: 120 },
      optionsKicker: { label: "采购入口小标题", en: "Choose Your Ordering Path", zh: "选择您的采购方式", max: 80 },
      optionsTitle: { label: "采购入口主标题", en: "Shopping for Yourself or Buying in Bulk?", zh: "您是个人选购，还是批量采购？", max: 120,
        legacyDefault: { en: "Find the right order option", "zh-CN": "选择适合你的采购方式" } },
      optionsIntro: { label: "采购入口简介", en: "Find the right ordering option for your needs, from individual purchases to wholesale and team orders.", zh: "从个人购买到批发和球队订单，选择适合您需求的采购方式。", max: 400 },
      retailLabel: { label: "个人买家标签", en: "Individual Buyers", zh: "个人买家", max: 80 },
      retailTitle: { label: "首屏标签 · 个人购买", en: "Individual orders", zh: "个人购买", max: 120 },
      retailCardTitle: { label: "个人买家标题", en: "Individual & Small Orders", zh: "个人及小批量订单", max: 120,
        legacyDefault: { en: "Individual orders", "zh-CN": "个人购买" } },
      retailText: { label: "个人买家说明", en: "Browse our football jersey collection and explore available styles for personal purchases and smaller orders.", zh: "浏览足球球衣目录，查看适合个人购买与小批量订单的款式。", max: 600,
        legacyDefault: { en: "Explore the catalog and tell us which styles and sizes interest you.", "zh-CN": "浏览球衣目录，告诉我们你想了解的款式和尺码。" } },
      retailButton: { label: "个人买家按钮", en: "Browse Products", zh: "浏览产品", max: 80 },
      teamTitle: { label: "首屏标签 · 球队采购", en: "Team orders", zh: "球队采购", max: 120 },
      teamText: { label: "球队采购说明", en: "Share your team’s size mix, quantities, and delivery destination.", zh: "提供球队需要的尺码组合、数量和收货地区。", max: 600 },
      wholesaleLabel: { label: "企业买家标签", en: "Business Buyers", zh: "企业买家", max: 80 },
      wholesaleTitle: { label: "首屏标签 · 批量采购", en: "Wholesale", zh: "批量采购", max: 120 },
      wholesaleCardTitle: { label: "企业买家标题", en: "Wholesale, Teams & Clubs", zh: "批发、球队与俱乐部", max: 120,
        legacyDefault: { en: "Wholesale", "zh-CN": "批量采购" } },
      wholesaleText: { label: "企业买家说明", en: "Share your product selection, quantities, customization needs and destination to request a wholesale quotation.", zh: "提供所需款式、数量、定制要求及收货地区，获取批发报价。", max: 600,
        legacyDefault: { en: "Ask for current availability and a quote for your selected products.", "zh-CN": "咨询所选款式的当前供应情况和批量报价。" } },
      wholesaleButton: { label: "企业买家按钮", en: "Request a Wholesale Quote", zh: "获取批发报价", max: 80 },
      customTitle: { label: "首屏标签 · 定制服务", en: "Customization", zh: "球衣定制", max: 120 },
      customText: { label: "定制服务说明", en: "Send your requirements for names, numbers, or other customization.", zh: "发送姓名、号码等印制需求，确认可选方案。", max: 600 },
      teamCalloutTitle: { label: "右侧标题", en: "Plan Your Team or Custom Order", zh: "安排球队采购与定制", max: 120,
        legacyDefault: { en: "Plan a team or custom order", "zh-CN": "安排球队采购与定制" } },
      teamCalloutText: revisedCopy("右侧说明", "Start with the jersey styles you like. Share your required sizes, quantities, delivery destination and customization details so we can help arrange the right solution for your team.", "先选好喜欢的球衣款式，再告诉我们尺码、数量、收货地区和定制需求，我们会协助安排适合球队的方案。", 600, "Start with the styles you like. Send us your sizes, quantities, delivery location and printing requirements so we can confirm the available options for your team.", "先选好款式，再发来尺码、数量、收货地区和印制要求，我们会与你确认可选方案。", "Start with the styles you like. Send the sizes, quantities, delivery location, and any printing requirements so we can confirm the options for your team."),
      teamCalloutLink: { label: "WhatsApp 按钮文字", en: "Discuss Your Team Order", zh: "咨询球队采购", max: 120,
        legacyDefault: { en: "Discuss a team order", "zh-CN": "咨询球队采购" } },
      supplyTitle: revisedCopy("首页入口标题", "Supply & Quality", "供应与质量", 120, "Supply & quality"),
      supplyText: revisedCopy("首页入口介绍", "From product preparation and customization to order checks and international shipping.", "从商品准备和定制，到订单检查和国际发运。", 600, "Confirm specifications, availability, and delivery details before placing your order.", "下单前确认商品规格、供应情况和运输细节。"),
      supplyLink: revisedCopy("首页入口按钮文字", "Explore Our Supply & Quality", "了解我们的供应与质量", 120, "Explore supply and quality", "了解供应与质量"),
      processKicker: { label: "流程小标题", en: "Order Process", zh: "订单流程", max: 60 },
      processTitle: { label: "流程主标题", en: "How to Order", zh: "如何订购", max: 120,
        legacyDefault: { en: "How to order", "zh-CN": "询价流程" } },
      processIntro: { label: "流程简介", en: "A simple inquiry process for retail, wholesale and custom jersey orders.", zh: "零售、批发和定制球衣订单的询价流程简单便捷。", max: 400 },
      step1Title: { label: "步骤一标题", en: "Share and Confirm Your Requirements", zh: "分享并确认您的需求", max: 120,
        legacyDefault: { en: "Choose your styles", "zh-CN": "选择款式" } },
      step1Text: { label: "步骤一说明", en: "Tell us which products, sizes, quantities, customization and delivery destination you need.", zh: "请告诉我们您需要的产品、尺码、数量、定制要求和交货地点。", max: 600,
        legacyDefault: { en: "Open the product page and check the gallery and specifications.", "zh-CN": "打开商品详情，查看相册和规格。" } },
      step2Title: { label: "步骤二标题", en: "Review the Quote and Order Details", zh: "查看报价和订单详情", max: 120,
        legacyDefault: { en: "Send your requirements", "zh-CN": "发送需求" } },
      step2Text: { label: "步骤二说明", en: "Review the quote and agree on the specifications and options before proceeding.", zh: "继续之前，请仔细核对报价，并就规格和可选方案达成一致。", max: 600,
        legacyDefault: { en: "Share the product, sizes, quantity, and destination on WhatsApp.", "zh-CN": "通过 WhatsApp 告知商品、尺码、数量及收货地。" } },
      step3Title: { label: "步骤三标题", en: "Production or Stock Preparation", zh: "生产或库存准备", max: 120,
        legacyDefault: { en: "Confirm the details", "zh-CN": "确认报价与安排" } },
      step3Text: { label: "步骤三说明", en: "We prepare in-stock items based on confirmed availability and produce custom orders to the agreed requirements.", zh: "现货按确认的库存安排备货，定制订单则按约定要求安排生产。", max: 600,
        legacyDefault: { en: "Confirm availability, customization, and shipping before ordering.", "zh-CN": "下单前确认供应情况、定制方案和运输安排。" } },
      step4Title: { label: "步骤四标题", en: "Quality Check, Packing and Shipping", zh: "质量检查、包装和运输", max: 120 },
      step4Text: { label: "步骤四说明", en: "We check and pack the order, then confirm shipping options, costs and estimated delivery based on quantity, destination and requirements.", zh: "订单经检查和包装后安排发运。我们会根据数量、目的地和具体要求确认运输方式、费用和预计送达时间。", max: 600 },
      faqTitle: { label: "常见问题区标题", en: "Frequently asked questions", zh: "常见问题", max: 120 },
      question1: { label: "问题一", en: "What should I include in a quote request?", zh: "询价时需要提供哪些资料？", max: 120 },
      answer1: { label: "回答一", en: "Send the product link, sizes, quantity, and delivery destination.", zh: "发送商品链接、尺码、数量及收货地区。", max: 600 },
      question2: { label: "问题二", en: "Can I ask about customization?", zh: "可以咨询定制吗？", max: 120 },
      answer2: { label: "回答二", en: "Tell us which names or numbers you want and share a reference if you have one.", zh: "告诉我们需要印制的姓名和号码，有参考图也可发给我们。", max: 600 },
      question3: { label: "问题三", en: "How do I confirm shipping?", zh: "如何确认运输方案？", max: 120 },
      answer3: { label: "回答三", en: "Share your delivery country or postcode to discuss available shipping arrangements.", zh: "提供收货国家或邮编，方便确认可选的运输安排。", max: 600 },
      closingTitle: { label: "底部询盘标题", en: "Ready to discuss your jersey needs?", zh: "想聊聊你的球衣需求？", max: 120 },
      closingBody: { label: "底部询盘说明", en: "Tell us the products, quantities, or customization requirements you need, and our team will help you understand the available options.", zh: "告诉我们你需要的商品、数量或定制要求，我们会帮你了解可选方案。", max: 500 },
      closingBrowse: { label: "查看产品按钮", en: "View Products", zh: "查看产品", max: 80 },
      closingLink: { label: "底部 WhatsApp 按钮", en: "Inquire via WhatsApp", zh: "通过 WhatsApp 询价", max: 120 },
      teamTag1: { label: "左侧需求标签一", en: "Names & Numbers", zh: "姓名与号码", max: 60,
        legacyDefault: { en: "Names & numbers", "zh-CN": "姓名与号码" } },
      teamTag2: { label: "左侧需求标签二", en: "Size Breakdown", zh: "尺码组合", max: 60,
        legacyDefault: { en: "Size mix", "zh-CN": "尺码组合" } },
      teamTag3: revisedCopy("左侧需求标签三", "Team Order Quantity", "球队订单数量", 60, "Team Quantities", "球队采购数量", "Team quantities"),
      emptyFeatured: { label: "精选区暂无商品提示", en: "Jerseys will appear here when published.", zh: "商品上架后会在这里显示。", max: 120 },
    },
  },
  products: {
    label: "产品目录", url: "/products",
    fields: {
      title: { label: "目录标题", en: "Football jersey catalog", zh: "足球球衣目录", max: 120 },
      intro: procurementCopy("目录简介", "Browse football jerseys for retail, club and group orders. Compare product photos, styles and quantity prices, then shortlist the exact listings you want quoted.", "浏览球衣款式和分类，进入详情查看图片与规格。", 600, "Explore our soccer jersey collection for individual purchases, team orders and wholesale sourcing. Browse available styles, compare product details and discover customization options."),
      seoTitle: { label: "SEO 标题", en: "FXF Football Jersey Catalog", zh: "足球球衣目录", max: 120 },
      seoDescription: procurementCopy("SEO 描述", "Browse football jerseys for bulk orders. Compare styles and quantity prices, then ask FXF for a mixed-size or team quote on WhatsApp.", "浏览足球球衣目录，查看分类、商品照片和规格。", 160, "Browse wholesale soccer jerseys for retailers, clubs and teams. Explore available styles, tiered pricing, customization options and international shipping."),
      allLabel: { label: "全部分类按钮", en: "All jerseys", zh: "全部球衣", max: 120 },
      emptyText: { label: "暂无商品提示", en: "No products yet.", zh: "暂无商品。", max: 600 },
    },
  },
  factory: {
    label: "供应与质量", url: "/factory", image: "供应与质量首图",
    fields: {
      title: { label: "页面标题", en: "Supply & Quality", zh: "供应与质量", max: 120 },
      intro: factoryCopy("详情页副标题", "Reliable sportswear supply, covering product preparation, customization, quality checks and international delivery.", "提供可靠的运动服装供应，涵盖产品准备、定制、质量检查及国际配送。", 600, "Reliable sportswear supply, from product preparation and customization to quality checks and international delivery.", "从商品准备和定制，到订单检查和国际发运。", "From product preparation and customization to order checks and international shipping."),
      body: revisedCopy("灵活采购 · 介绍", "Share your preferred products, sizes, quantities and delivery destination. We will help confirm the available options for your order.", "告诉我们所需商品、尺码、数量和收货地区，我们会协助确认适用的采购选项。", 600, "Share the styles and quantities you need, so we can verify availability and discuss how your order will be prepared.", "告诉我们你需要的款式和数量，方便核对供应情况并沟通备货安排。"),
      imageAlt: { label: "首图替代文字", en: "Football jersey printing, embroidery, labels and packaging options", zh: "足球球衣的印花、刺绣、标签及包装选项", max: 120 },
      panelTitle: revisedCopy("灵活采购 · 标题", "Flexible Order Options", "灵活的采购选项", 120, "Supply Overview", "供应概览"),
      productionTitle: orderFlowCopy("生产准备标题", "Production Preparation", "生产准备", 120, {
        en: ["Production Process"], "zh-CN": ["生产流程"],
      }),
      productionText: orderFlowCopy("生产准备介绍", "We prepare materials and arrange printing, cutting and sewing according to confirmed product and design requirements.", "我们根据已确认的产品与设计要求备料，并安排印花、裁剪和缝制。", 600, {
        en: ["We arrange material preparation, printing, cutting and sewing according to confirmed product and design requirements.", "We confirm specifications, prepare fabric, print and cut, sew, then check and pack the order. The sequence depends on the approved design."],
        "zh-CN": ["根据已确认的产品和设计要求，安排备料、印花、裁剪及缝制。", "确认规格并准备面料后，按已确认的设计安排印制、裁剪、缝制、检查和打包。实际流程以确认的设计为准。"],
      }),
      orderProductionTitle: orderFlowCopy("模块主标题", "How Your Order Works", "您的订单如何处理", 120, {
        en: ["Order Production & Quality Control"], "zh-CN": ["订单生产与质量管理"],
      }),
      orderProductionIntro: orderFlowCopy("模块副标题", "From product selection and customization to quality checks and international delivery, here's how we coordinate each stage of your order.", "从产品选择和定制到质量检查及国际配送，以下是我们协调订单各环节的方式。", 600, {
        en: ["From product preparation and customization to order checks and international delivery, we coordinate the key stages of your order."],
        "zh-CN": ["从产品准备和定制到订单检查及国际配送，我们协调订单的各个关键环节。"],
      }),
      productionCustomizationTitle: orderFlowCopy("定制标题", "Customization", "定制", 120, {
        en: ["Customization Options"], "zh-CN": ["定制服务"],
      }),
      productionCustomizationText: orderFlowCopy("定制介绍", "We support names, numbers, team logos and other personalized design requirements.", "我们支持姓名、号码、队徽及其他个性化设计要求。", 600, {
        en: ["We support personalized details such as names, numbers, team logos and other design requirements."],
        "zh-CN": ["支持姓名、号码、队徽等个性化细节及其他设计要求。"],
      }),
      productionQualityTitle: { label: "发货前检查标题", en: "Pre-Dispatch Quality Checks", zh: "发货前质量检查", max: 120 },
      productionQualityText: orderFlowCopy("发货前检查介绍", "We check each order against confirmed product specifications, sizes, quantities and customization requirements before dispatch.", "发货前，我们逐单核对已确认的产品规格、尺码、数量和定制要求。", 600, {
        en: ["We check orders against confirmed product specifications, sizes, quantities and customization requirements before dispatch."],
        "zh-CN": ["发货前，我们按已确认的产品规格、尺码、数量和定制要求核对订单。"],
      }),
      productionShippingTitle: { label: "包装与运输标题", en: "Packaging & Shipping", zh: "包装与运输", max: 120 },
      productionShippingText: orderFlowCopy("包装与运输介绍", "We arrange international shipping for individual, team and wholesale orders. Shipping methods and estimated delivery times depend on order quantity and destination.", "我们为个人、球队及批发订单安排国际配送。运输方式和预计时效取决于订单数量和收货地区。", 600, {
        en: ["We arrange international shipping for individual, team and wholesale orders. Methods, costs and estimated delivery times depend on order quantities and destination."],
        "zh-CN": ["我们为个人、球队及批发订单安排国际配送。运输方式、费用和预计时效取决于订单数量和收货地区。"],
      }),
      customizationTitle: { label: "定制选项标题", en: "Customization Options", zh: "定制选项", max: 120 },
      customizationText: revisedCopy("定制选项 · 介绍", "Discuss your design requirements, reference images and customization details with our team to explore available options.", "与我们沟通设计要求、参考图片和定制细节，了解可选方案。", 600, "Share your artwork, reference images or requirements to discuss printing and customization options.", "提供设计稿、参考图片或具体要求，方便沟通印制和定制选项。"),
      point1Title: { label: "备货区标题", en: "Stock Preparation", zh: "备货安排", max: 120 },
      point1Text: orderFlowCopy("库存准备介绍", "We review selected styles, sizes and quantities, then confirm availability for each order.", "我们核对所选款式、尺码及数量，再逐单确认供应情况。", 600, {
        en: ["We confirm styles, sizes and quantities before arranging stock. Availability is confirmed for each order."],
        "zh-CN": ["备货前会核对款式、尺码和数量。具体供应情况以逐单确认为准。"],
      }),
      stockEyebrow: { label: "模块小标题", en: "SUPPLY & QUALITY", zh: "供应与质量", max: 80 },
      stockImageAlt: { label: "库存准备图片替代文字", en: "Football Jersey Wholesale Warehouse Stock Preparation and Inventory Shelves", zh: "足球球衣批发仓库中的备货货架与库存", max: 160 },
      stockStyleTitle: { label: "款式核对标题", en: "Style Review", zh: "款式核对", max: 80 },
      stockStyleText: { label: "款式核对说明", en: "Selected styles", zh: "所选款式", max: 120 },
      stockCheckingTitle: { label: "订单核查标题", en: "Order Checking", zh: "订单核查", max: 80 },
      stockCheckingText: { label: "订单核查说明", en: "Sizes & quantities", zh: "尺码与数量", max: 120 },
      stockAvailabilityTitle: { label: "供应确认标题", en: "Availability", zh: "供应确认", max: 80 },
      stockAvailabilityText: { label: "供应确认说明", en: "Order confirmation", zh: "逐单确认", max: 120 },
      factoryGallery2Alt: { label: "生产环境图替代文字", en: "Factory and jersey production area", zh: "工厂与球衣生产环境", max: 120 },
      factoryGallery3Alt: { label: "产品细节图替代文字", en: "Football jersey details", zh: "足球球衣细节", max: 120 },
      warehouseAlt: { label: "备货图替代文字", en: "Individually packed football jerseys grouped by style", zh: "按款式归类的独立包装球衣", max: 120 },
      point2Title: revisedCopy("质量协调 · 标题", "Quality Coordination", "质量协调", 120, "Quality Requirements", "质量要求"),
      point2Text: revisedCopy("质量协调 · 介绍", "We review confirmed product specifications and coordinate order checks before dispatch.", "发货前，我们核对已确认的商品规格，并协调订单检查。", 600, "We confirm the product specifications, materials and quality-check requirements for each order.", "每笔订单会核对产品规格、面料及品质检查要求。"),
      point3Title: revisedCopy("包装和发运 · 标题", "Packaging & Shipping", "包装与发运", 120, "Packing and Shipping"),
      point3Text: revisedCopy("包装和发运 · 介绍", "We support international shipping for individual, team and wholesale orders. Available methods, costs and estimated delivery times depend on order quantities and destination.", "我们支持个人、球队及批发订单的国际配送。运输方式、费用和预计时效取决于订单数量和收货地区。", 600, "Packing requirements, shipping methods, costs and estimated timing are agreed according to quantity and destination.", "根据订单数量和目的地确认包装要求、运输方式、费用及预计时效。"),
      galleryTitle: { label: "供应图库标题", en: "Inside Our Supply Process", zh: "走进我们的供应流程", max: 120 },
      galleryText: { label: "供应图库简介", en: "A closer look at the production, preparation and packing behind our sportswear supply.", zh: "了解运动服饰生产、备货和包装的实际流程。", max: 600 },
      audienceTitle: { label: "服务对象标题", en: "Who We Support", zh: "服务对象", max: 120 },
      audienceText: { label: "服务对象说明", en: "We welcome inquiries from individual buyers, clubs, teams, retailers and wholesale customers.", zh: "欢迎个人买家、俱乐部、球队、零售商及批发客户咨询。", max: 600 },
      closingTitle: { label: "底部询盘标题", en: "Let’s discuss your jersey requirements", zh: "一起确认你的球衣采购需求", max: 120 },
      closingText: { label: "底部询盘说明", en: "Share the style, quantity and delivery country so we can discuss your supply options.", zh: "发给我们所需款式、数量和收货国家，我们会和你确认可选的供货方案。", max: 600 },
      quoteLabel: { label: "联系表单按钮", en: "Request a Quote", zh: "提交询盘", max: 80 },
      seoTitle: { label: "SEO 标题", en: "Jersey Supply and Quality", zh: "球衣供应与质量", max: 120 },
      seoDescription: { label: "SEO 描述", en: "Learn how to confirm availability, specifications, quality requirements, and delivery for a jersey order.", zh: "了解球衣供货、规格、品质和运输安排如何确认。", max: 160 },
      cta: revisedCopy("详情页 WhatsApp 按钮文字", "Discuss Your Order", "沟通您的订单", 120, "Discuss your requirements", "通过 WhatsApp 沟通需求"),
    },
  },
  about: {
    label: "关于我们", url: "/about", image: "公司介绍 · 工厂图片",
    fields: {
      kicker: { label: "公司介绍小标题", en: "ABOUT FXF", zh: "ABOUT FXF", max: 80 },
      title: { label: "Banner · 主标题", en: "About FXF", zh: "关于 FXF", max: 120,
        legacyDefault: { en: "About Us", "zh-CN": "关于我们" } },
      intro: { label: "公司介绍副标题", en: "A sportswear supplier with our own factory", zh: "拥有自有生产工厂的专业运动服饰供应商", max: 600,
        legacyDefault: { en: "A football jersey catalog for individual buyers, teams, and wholesale inquiries.", "zh-CN": "面向个人买家、球队和批量采购客户的足球球衣目录。" } },
      body: { label: "公司介绍正文", en: "FXF supplies football jerseys and teamwear to individual buyers, clubs, teams, wholesalers, and retailers. Our own factory supports teamwear customization, including names, numbers, and team logos.\n\nShare your preferred styles, quantities, and customization needs so we can discuss production and supply options for your order.", zh: "FXF 为个人买家、俱乐部、球队、批发商和零售商供应足球球衣及运动服饰。我们拥有自有生产工厂，可按订单需求提供姓名、号码和球队标识等定制服务。\n\n欢迎提供所需款式、数量和定制要求，我们会与您确认适合的生产与供货方案。", max: 1600,
        legacyDefault: { en: "Use the catalog to compare styles and share your requirements with us. We can then discuss which options are available for your order.", "zh-CN": "你可以先在目录中对比款式，再把采购要求发给我们，一起确认可选方案。" } },
      imageAlt: { label: "配图 Alt", en: "Football jersey collection", zh: "足球球衣款式展示", max: 120 },
      panelTitle: aboutCardCopy("客户类型标题", "Who We Serve", "我们服务的客户", 120, "Who we work with", "适合哪些客户"),
      audienceKicker: { label: "客户类型小标题", en: "OUR CUSTOMERS", zh: "客户类型", max: 80 },
      audienceIntro: aboutCardCopy("客户类型副标题", "From individual buyers to football clubs and wholesale partners, we provide sportswear solutions tailored to different purchasing needs.", "为不同采购需求的客户提供运动服饰产品与生产供应服务。", 600, "We supply sportswear and production services for a range of purchasing needs.", "为不同采购需求的客户提供运动服饰产品与生产供应服务。"),
      point1Title: aboutCardCopy("卡片一标题", "Individual Buyers", "个人买家", 120, "Individual buyers", "个人买家"),
      point1Text: aboutCardCopy("卡片一说明", "Explore our football jersey collections for personal purchases and small orders, with support for product selection and availability.", "适合个人选购及小批量订单，支持产品咨询与采购需求沟通。", 600, "Browse styles for personal purchases or small orders and ask us about products and availability.", "浏览单件款式并询问尺码。", "Browse individual styles and ask about sizing."),
      point2Title: aboutCardCopy("卡片二标题", "Clubs & Teams", "俱乐部与球队", 120, "Clubs and teams", "俱乐部与球队"),
      point2Text: aboutCardCopy("卡片二说明", "Equip your team with football jerseys and sportswear, including custom names, numbers, team logos and mixed-size orders.", "提供球队球衣及运动服饰定制生产，支持姓名、号码和球队标识定制。", 600, "Order custom jerseys and sportswear for your team, with options for names, numbers, and team logos.", "沟通成套球衣、混合尺码和印制需求。", "Discuss matching kits and printing requirements."),
      point3Title: aboutCardCopy("卡片三标题", "Wholesalers & Retailers", "批发与零售商", 120, "Wholesalers and retailers", "批量采购客户", "Wholesale buyers"),
      point3Text: aboutCardCopy("卡片三说明", "Source football jerseys and sportswear with quantity-based wholesale pricing, customization options and order coordination.", "依托自有生产工厂，为批发商和零售商提供产品供应及批量采购报价。", 600, "Source sportswear from our factory and request quotes for bulk orders.", "提供尺码组合和总数量以获取报价。", "Share your size mix and total quantities to request a quote."),
      partnershipKicker: aboutCardCopy("合作优势小标题", "OUR ADVANTAGES", "合作伙伴关系", 80, "Partnership", "合作伙伴关系"),
      partnershipTitle: aboutCardCopy("合作优势主标题", "Why Partner with FXF?", "为什么选择与我们合作", 120, "Why Work With Us", "为什么选择与我们合作"),
      partnershipIntro: { label: "合作优势副标题", en: "Practical sourcing solutions, flexible customization and dedicated order support for your sportswear business.", zh: "提供灵活的采购、定制与订单支持，服务不同规模的运动服饰买家。", max: 600 },
      partnershipBenefit1: aboutCardCopy("优势一标题", "Flexible Order Quantities", "灵活的订单选项", 120, "Flexible Order Options", "灵活的订单选项"),
      partnershipBenefit1Text: { label: "优势一说明", en: "Flexible purchasing options for small orders, team requirements and bulk sourcing.", zh: "支持小批量订单、球队订单及批量采购。", max: 600 },
      partnershipBenefit2: aboutCardCopy("优势二标题", "Custom Jersey Solutions", "定制球衣支持", 120, "Custom Jersey Support", "定制球衣支持"),
      partnershipBenefit2Text: { label: "优势二说明", en: "Personalize your jerseys with names, numbers, team logos and sponsor prints.", zh: "支持在球衣上印制姓名、号码、球队标识和赞助商图样。", max: 600 },
      partnershipBenefit3: aboutCardCopy("优势三标题", "Product Quality Checks", "质量协调", 120, "Quality Coordination", "质量协调"),
      partnershipBenefit3Text: { label: "优势三说明", en: "Order specifications and product details are checked before dispatch.", zh: "发货前检查订单规格和产品细节。", max: 600 },
      partnershipBenefit4: aboutCardCopy("优势四标题", "International Shipping", "国际运输支持", 120, "International Shipping Support", "国际运输支持"),
      partnershipBenefit4Text: { label: "优势四说明", en: "International delivery options with shipment tracking and destination-based shipping arrangements.", zh: "提供国际运输选项，可根据目的地安排配送及货件跟踪。", max: 600 },
      partnershipBenefit5: aboutCardCopy("优势五标题", "In-House Production", "自有工厂生产", 120, "Production at Our Own Factory", "自有工厂生产"),
      partnershipBenefit5Text: { label: "优势五说明", en: "Our own production facility supports sportswear preparation and customization.", zh: "依托自有工厂提供运动服饰生产准备及定制服务。", max: 600 },
      partnershipBenefit6: aboutCardCopy("优势六标题", "Tiered Wholesale Pricing", "批量采购报价", 120, "Quotes for Bulk Orders", "批量采购报价"),
      partnershipBenefit6Text: { label: "优势六说明", en: "Clear quantity-based pricing for wholesalers, retailers and bulk buyers.", zh: "为批发商、零售商及批量采购客户提供按数量分档的报价。", max: 600 },
      bannerIntro: { label: "Banner · 副标题", en: "Professional Sportswear Manufacturer & Global Wholesale Supplier", zh: "专业运动服饰生产工厂与全球批发供应商", max: 420 },
      bannerCta: { label: "Banner · 按钮文字", en: "Contact Us on WhatsApp", zh: "WhatsApp 联系我们", max: 100 },
      companyTitle: { label: "公司介绍 · 主标题", en: "About Our Company", zh: "关于 FXF", max: 120 },
      highlightsTitle: { label: "企业实力 · 标题", en: "Company Highlights", zh: "企业实力", max: 120 },
      highlight1Title: { label: "生产经验 · 标题", en: "Manufacturing Experience", zh: "生产经验", max: 100 },
      highlight1Value: { label: "生产经验 · 数值", en: "12", zh: "12", max: 60 },
      highlight1Unit: { label: "生产经验 · 单位", en: "Years", zh: "年", max: 30, optional: true },
      highlight1Text: { label: "生产经验 · 说明", en: "", zh: "", max: 300, optional: true },
      highlight2Title: { label: "生产基地 · 标题", en: "Manufacturing Base", zh: "生产基地", max: 100 },
      highlight2Value: { label: "生产基地 · 数值", en: "Guangzhou, China", zh: "中国广州", max: 60 },
      highlight2Unit: { label: "生产基地 · 单位", en: "", zh: "", max: 30, optional: true },
      highlight2Text: { label: "生产基地 · 说明", en: "", zh: "", max: 300, optional: true },
      highlight3Title: { label: "自有工厂 · 标题", en: "Direct Manufacturing", zh: "自有生产", max: 100 },
      highlight3Value: { label: "自有工厂 · 数值", en: "In-House Factory", zh: "自有生产工厂", max: 60 },
      highlight3Unit: { label: "自有工厂 · 单位", en: "", zh: "", max: 30, optional: true },
      highlight3Text: { label: "自有工厂 · 说明", en: "", zh: "", max: 300, optional: true },
      highlight4Title: { label: "国际市场 · 标题", en: "Europe, Americas & Middle East", zh: "欧美及中东市场", max: 100 },
      highlight4Value: { label: "国际市场 · 数值", en: "Global Markets", zh: "国际市场", max: 60 },
      highlight4Unit: { label: "国际市场 · 单位", en: "", zh: "", max: 30, optional: true },
      highlight4Text: { label: "国际市场 · 说明", en: "", zh: "", max: 300, optional: true },
      showcaseTitle: { label: "工厂展示 · 总标题", en: "Factory & Customization", zh: "工厂实力与定制服务", max: 120 },
      showcaseIntro: { label: "工厂展示 · 说明", en: "Explore our manufacturing facilities, company documentation, and sportswear customization capabilities.", zh: "了解我们的生产环境、企业资料及运动服饰定制能力。", max: 600 },
      closingTitle: { label: "底部询价 · 标题", en: "Let's Build Your Next Order", zh: "开启您的采购合作", max: 120 },
      closingIntro: { label: "底部询价 · 说明", en: "Contact us for wholesale sportswear pricing and customized teamwear solutions.", zh: "联系我们，获取运动服饰批发报价及个性化定制方案。", max: 600 },
      productsCta: { label: "底部询价 · 商品按钮", en: "View Products", zh: "查看产品", max: 100 },
      seoTitle: { label: "SEO 标题", en: "About FXF", zh: "关于我们的足球球衣目录", max: 120 },
      seoDescription: { label: "SEO 描述", en: "Explore how individual buyers, football teams, and wholesale customers can request jersey information.", zh: "了解个人买家、足球队和批量采购客户如何咨询球衣。", max: 160 },
      cta: { label: "底部询价 · WhatsApp 按钮", en: "Contact Us on WhatsApp", zh: "WhatsApp 联系我们", max: 120 },
    },
  },
  contact: {
    label: "联系我们", url: "/contact", image: "联系页配图",
    fields: {
      title: { label: "页面标题", en: "Contact Us", zh: "联系我们", max: 120 },
      kicker: { label: "首屏小标题", en: "Get a quick quote", zh: "快速获取报价", max: 80 },
      intro: { label: "首屏介绍", en: "Tell us which products, quantities, or custom options you need. We’ll get back to you as soon as possible.", zh: "告诉我们你想采购的球衣、数量或定制需求，我们会尽快回复。", max: 600 },
      formTitle: { label: "询价表单标题", en: "Request a Quote", zh: "提交询价", max: 120 },
      formSubmit: { label: "提交按钮", en: "Send Inquiry", zh: "发送询盘", max: 60 },
      fieldName: { label: "姓名字段", en: "Your Name", zh: "姓名", max: 60 },
      fieldCompany: { label: "公司字段", en: "Your Company", zh: "公司", max: 60 },
      fieldEmail: { label: "邮箱字段", en: "Email", zh: "邮箱", max: 60 },
      fieldWhatsapp: { label: "WhatsApp / 电话字段", en: "WhatsApp / Phone", zh: "WhatsApp / 电话", max: 60 },
      fieldCountry: { label: "国家 / 地区字段", en: "Country / Region", zh: "国家 / 地区", max: 60 },
      fieldBusinessType: { label: "企业类型字段", en: "Business Type", zh: "企业类型", max: 60 },
      fieldInterest: { label: "意向产品字段", en: "Product of Interest", zh: "意向产品", max: 60 },
      fieldEstimatedQuantity: { label: "预计采购数量字段", en: "Estimated Order Quantity", zh: "预计采购数量", max: 60 },
      fieldOrderType: { label: "订单类型字段", en: "Order Type", zh: "订单类型", max: 60 },
      fieldMessage: { label: "留言字段", en: "Message", zh: "留言", max: 60 },
      messagePlaceholder: { label: "留言框提示", en: "Message", zh: "留言", max: 100 },
      chooseOption: { label: "下拉框提示", en: "Please select", zh: "请选择", max: 60 },
      floatingSupport: { label: "悬浮 WhatsApp 文字", en: "Online Support", zh: "在线支持", max: 40 },
      floatingEmail: { label: "悬浮邮件入口文字", en: "Email Us", zh: "给我们发邮件", max: 40 },
      infoTitle: { label: "联系信息标题", en: "Contact Information", zh: "联系信息", max: 120 },
      contactEmail: { label: "联系邮箱（选填）", en: "", zh: "", max: 254, optional: true },
      contactAddress: { label: "联系地址", en: "Guangzhou, Guangdong, China", zh: "中国广东省广州市", max: 160 },
      shippingMethods: { label: "运输方式（逗号分隔）", en: "DHL, FedEx, UPS, Sea Freight, Air Freight", zh: "DHL，FedEx，UPS，海运，空运", max: 160 },
      shippingNote: { label: "运输说明", en: "Shipping method, cost, and estimated delivery time depend on order quantity, destination, and requirements.", zh: "运输方式、费用和预计时效会根据订单数量、目的地和具体要求确认。", max: 600 },
      body: { label: "页面正文", en: "Send us the product link or name and describe what you need. Include your destination so we can discuss delivery options.", zh: "发送商品链接或名称，并说明所需款式和数量。请附上收货地区，方便沟通运输方案。", max: 1600 },
      imageAlt: { label: "配图 Alt", en: "Football jerseys", zh: "足球球衣", max: 120 },
      panelTitle: { label: "说明区标题", en: "What to include in your message", zh: "询价时请提供", max: 120 },
      point1Title: { label: "卡片一标题", en: "Product reference", zh: "商品信息", max: 120 },
      point1Text: { label: "卡片一说明", en: "Include the jersey link or product name.", zh: "附上球衣链接或商品名称。", max: 600 },
      point2Title: { label: "卡片二标题", en: "Sizes and quantities", zh: "尺码与数量", max: 120 },
      point2Text: { label: "卡片二说明", en: "Tell us your sizes, quantity, and any printing requirements.", zh: "说明尺码、数量和印制要求。", max: 600 },
      point3Title: { label: "卡片三标题", en: "Delivery destination", zh: "收货地区", max: 120 },
      point3Text: { label: "卡片三说明", en: "Include your destination country and postcode when available.", zh: "请提供收货国家，有邮编也可一并发来。", max: 600 },
      seoTitle: { label: "SEO 标题", en: "Contact Us on WhatsApp", zh: "联系我们 · WhatsApp 询价", max: 120 },
      seoDescription: { label: "SEO 描述", en: "Contact the football jersey catalog on WhatsApp to ask for product details and a quote.", zh: "通过 WhatsApp 咨询球衣产品信息并获取报价。", max: 160 },
      cta: { label: "WhatsApp 按钮", en: "Start a WhatsApp inquiry", zh: "发起 WhatsApp 询价", max: 120 },
    },
  },
} as const;
export type SiteSection = keyof typeof siteSections;
export type SiteCopy<T extends SiteSection> = Record<keyof typeof siteSections[T]['fields'], string>;
export type SiteCopyKey = `site_content:${SiteSection}:${StoreLocale}`;
export const informationPages = ['factory', 'about', 'contact'] as const;
export type InformationPage = (typeof informationPages)[number];
export const imageSections = ['home', 'factory', 'factoryStock', 'factoryWarehouse', 'factoryGallery2', 'factoryGallery3', 'about', 'contact'] as const;
export type ImageSection = (typeof imageSections)[number];
export type SiteImageKey = `site_image:${ImageSection}`;
export type SiteContentSettings = Partial<Record<SiteCopyKey, string>>;
export type SiteImages = Partial<Record<SiteImageKey, string>>;

export function siteCopyKey(section: SiteSection, locale: StoreLocale): SiteCopyKey {
  return `site_content:${section}:${locale}`;
}

export function siteImageKey(section: ImageSection): SiteImageKey {
  return `site_image:${section}`;
}

export function siteImageEditor(section: ImageSection) {
  return section === 'factoryStock' || section === 'factoryWarehouse' || section === 'factoryGallery2' || section === 'factoryGallery3' ? 'factory' : section;
}

export function siteImageLabel(section: ImageSection) {
  if (section === 'factoryStock') return '库存准备 · 模块配图';
  if (section === 'factoryWarehouse') return '库存准备后备图与分享备用图';
  if (section === 'factoryGallery2') return '供应画廊 · 工厂与生产环境图';
  if (section === 'factoryGallery3') return '供应画廊 · 球衣细节或质量检查图';
  return siteSections[section].image;
}

export function readStoredSiteCopy(raw: string | undefined): Record<string, unknown> {
  try {
    const value = JSON.parse(raw ?? '{}');
    if (value && typeof value === 'object' && !Array.isArray(value)) return value;
  } catch {
    // A legacy or invalid setting falls back to the theme defaults.
  }
  return {};
}

import { faqFields, pruneFaq } from './homeFaq.ts';

export function readSiteCopy<T extends SiteSection>(
  values: SiteContentSettings | undefined, section: T, locale: StoreLocale,
): SiteCopy<T> {
  const saved = readStoredSiteCopy(values?.[siteCopyKey(section, locale)]);
  const hasUpdatedDefaults = section === 'about'
    ? saved.aboutVersion === 1
    : typeof saved.step4Title === 'string' && saved.step4Title.trim() !== '';
  const hasOrderingPaths = typeof saved.optionsKicker === 'string' && saved.optionsKicker.trim() !== '';
  const result: Record<string, string> = Object.fromEntries(Object.entries(siteSections[section].fields).map(([key, field]) => {
    if ('optional' in field && field.optional && saved[key] === '') return [key, ''];
    const legacyKey = key === 'retailCardTitle' ? 'retailTitle' : key === 'wholesaleCardTitle' ? 'wholesaleTitle' : key;
    const value = saved[key] ?? saved[legacyKey];
    if (locale === 'en' && 'previousEnglishProcurementCopy' in field && value === field.previousEnglishProcurementCopy) {
      return [key, field.en];
    }
    if ('orderFlowLegacyDefaults' in field && saved.orderFlowVersion !== 1 &&
        typeof value === 'string' && field.orderFlowLegacyDefaults[locale].includes(value.trim())) {
      return [key, locale === 'zh-CN' ? field.zh : field.en];
    }
    const hasUpdatedField = 'aboutCardsRevision' in field ? (locale === 'en' ? saved.aboutCardsVersion === 1 : hasUpdatedDefaults)
      : 'factoryContentRevision' in field ? saved.factoryContentVersion === 1
      : 'supplyTeamRevision' in field ? saved.supplyTeamVersion === '1'
      : section === 'home' && /^(options|retail|wholesale|teamCallout|teamTag)/.test(key)
      ? hasOrderingPaths
      : hasUpdatedDefaults;
    return [key, typeof value === 'string' && value.trim() && value.length <= field.max &&
        (hasUpdatedField || !('legacyDefault' in field) || (value !== field.legacyDefault[locale] && (locale !== 'en' || !('olderEn' in field) || value !== field.olderEn)))
      ? value : locale === 'zh-CN' ? field.zh : field.en];
  }).map(([key, value]) => [key, displayFxfBrand(value)]));
  if (section === 'home' && typeof saved.faqOrder === 'string') {
    for (const [key, limit] of Object.entries(faqFields(saved))) {
      const value = saved[key];
      result[key] = typeof value === 'string' && value.length <= limit ? displayFxfBrand(value) : '';
    }
    return pruneFaq(result, saved.faqOrder) as SiteCopy<T>;
  }
  return result as SiteCopy<T>;
}

export function isInformationPath(path: string): boolean {
  return informationPages.some(section => path === siteSections[section].url || path === siteSections[section].url + '/');
}
