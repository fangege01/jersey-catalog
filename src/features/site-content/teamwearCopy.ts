export const teamwearHeading = {
  en: {
    label: 'OUR TEAMWEAR PROJECTS',
    title: 'Football Teamwear for Clubs & Teams',
    description: 'Explore coordinated football kits for clubs, training squads and organized groups. Discover different team styles, matching uniforms and customization options for a range of football teamwear orders.',
  },
  'zh-CN': {
    label: '我们的球队服装展示',
    title: '面向俱乐部与球队的足球服装',
    description: '探索适合足球俱乐部、训练队和各类团体的成套足球服装，了解不同球队风格、统一队服以及适用于不同采购需求的定制选项。',
  },
};

export const legacyTeamwearHeading = {
  label: 'Football Teamwear Projects',
  title: 'Teamwear Inspiration for Clubs, Teams & Groups',
  description: 'Discover football teamwear styles for clubs, teams and organized groups worldwide. From coordinated match kits to training jerseys, explore different colors, designs and player number combinations. FXFSource supports flexible customization and bulk ordering for teams of different sizes.',
};

const originalProjects = {
  'media/5b6c6496468425c4d2bd.webp': {
    previous: {
      title: 'Football Teamwear Projects',
      body: 'Explore football teamwear for clubs and teams worldwide. From coordinated match kits to training apparel, FXFSource offers customizable designs, player names and numbers, and flexible ordering options for teams of different sizes.',
      alt: 'Football team wearing coordinated navy blue jerseys with individual player numbers on an outdoor pitch',
    },
    en: {
      title: 'Club Team Kits',
      body: 'Coordinated football kits for clubs, featuring matching team colors, player numbers and unified squad styles.',
      alt: 'Squad posing on a pitch in numbered navy and red kits with a yellow goalkeeper jersey',
    },
    'zh-CN': {
      title: '俱乐部成套队服',
      body: '为足球俱乐部搭配统一的球队配色、球员号码和队服款式。',
      alt: '球员在球场上合照，穿着带号码的深蓝红色球衣，守门员身穿黄色球衣',
    },
  },
  'media/1001d2ff2c5f48390a96.webp': {
    previous: {
      title: 'Football Jersey Designs & Colorways',
      body: 'Explore a variety of football jersey designs, colors and styles for clubs, teams and wholesale buyers. From classic team colors to modern graphic patterns, FXFSource offers flexible customization options, including player names, numbers and coordinated team kits for different ordering needs.',
      alt: 'Football teamwear showcase featuring multiple jersey colors, designs and player number combinations',
    },
    en: {
      title: 'Training & Matchwear',
      body: 'Football training wear and matchday uniforms designed to create a consistent look across the squad.',
      alt: 'Players posing in numbered football jerseys in blue, white, red, yellow and other colorways',
    },
    'zh-CN': {
      title: '训练与比赛服装',
      body: '足球训练服和比赛队服，让全队保持统一的着装风格。',
      alt: '球员合照展示蓝色、白色、红色、黄色等不同配色的号码球衣',
    },
  },
  'media/6e8805a1e9f6f1fb55b6.webp': {
    previous: {
      title: 'Football Team Training & Performance',
      body: 'Discover football teamwear designed for training sessions and match preparation. From coordinated training jerseys to team apparel in different colors and styles, FXFSource supports clubs and teams with flexible customization, player numbering and bulk ordering options.',
      alt: 'Football players wearing coordinated blue training jerseys during an outdoor team training session',
    },
    en: {
      title: 'Group & Community Orders',
      body: 'Matching football jerseys for community clubs, organized groups and team purchasing projects.',
      alt: 'Players in matching blue numbered jerseys running a drill between orange cones on a grass pitch',
    },
    'zh-CN': {
      title: '团体与社区采购',
      body: '为社区俱乐部、组织团体与队服采购项目提供统一款式的足球球衣。',
      alt: '穿统一蓝色号码球衣的球员在草地球场绕橙色标志桶训练',
    },
  },
};

export function refreshTeamwearCopy(imageKey: string, field: 'title' | 'body' | 'alt', value: string, locale: keyof typeof teamwearHeading) {
  if (!Object.hasOwn(originalProjects, imageKey)) return value;
  const project = originalProjects[imageKey as keyof typeof originalProjects];
  return value === project.previous[field] ? project[locale][field] : value;
}
