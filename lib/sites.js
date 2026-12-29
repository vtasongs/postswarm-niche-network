// Registry of the niche blog sites hosted by this app. Each site is published
// to by PostSwarm through the custom-site JSON adapter at /<slug>/api/posts.
export const SITES = [
  {
    slug: 'fitness',
    name: 'VitalPulse',
    tagline: 'Strength, stamina, and science-backed training.',
    description:
      'VitalPulse covers strength training, conditioning, mobility and nutrition with practical, evidence-aware guides for everyday athletes.',
    category: 'Fitness',
    layout: 'bold',
    palette: {
      bg: '#0d0f0c', surface: '#151a14', ink: '#f4f8ef', muted: '#a3b19c',
      accent: '#c8f53c', accentInk: '#10140a', border: '#263021',
    },
    headingFont: "'Helvetica Neue', Arial, sans-serif",
    bodyFont: "Georgia, 'Times New Roman', serif",
    seedTitle: 'Welcome to VitalPulse',
    seedExcerpt: 'What this publication covers, how we research it, and what to expect each week.',
  },
  {
    slug: 'beauty',
    name: 'GlowAtlas',
    tagline: 'Skincare, makeup, and rituals that actually work.',
    description:
      'GlowAtlas explores skincare science, ingredient literacy, makeup technique and self-care routines without the hype.',
    category: 'Beauty',
    layout: 'magazine',
    palette: {
      bg: '#fbf6f2', surface: '#ffffff', ink: '#2b1d22', muted: '#7a6469',
      accent: '#b6436b', accentInk: '#ffffff', border: '#eadcd6',
    },
    headingFont: "Didot, 'Bodoni MT', Georgia, serif",
    bodyFont: "'Segoe UI', Arial, sans-serif",
    seedTitle: 'Welcome to GlowAtlas',
    seedExcerpt: 'A calmer, clearer map to beauty routines grounded in ingredients and evidence.',
  },
  {
    slug: 'finance',
    name: 'LedgerWise',
    tagline: 'Clear money moves for everyday investors.',
    description:
      'LedgerWise breaks down budgeting, saving, investing and personal finance decisions in plain language.',
    category: 'Finance',
    layout: 'magazine',
    palette: {
      bg: '#f7f5ef', surface: '#ffffff', ink: '#101c2c', muted: '#5b6a7d',
      accent: '#b98a2f', accentInk: '#ffffff', border: '#e3ddcf',
    },
    headingFont: "Georgia, 'Times New Roman', serif",
    bodyFont: "'Segoe UI', Arial, sans-serif",
    seedTitle: 'Welcome to LedgerWise',
    seedExcerpt: 'How this publication helps you make calmer, better-informed money decisions.',
  },
  {
    slug: 'tech',
    name: 'CircuitBrief',
    tagline: 'AI, gadgets, and the systems shaping tomorrow.',
    description:
      'CircuitBrief explains emerging technology — artificial intelligence, chips, software and consumer devices — in context.',
    category: 'Technology',
    layout: 'bold',
    palette: {
      bg: '#070b12', surface: '#0f1622', ink: '#eaf2ff', muted: '#8fa3c0',
      accent: '#35d6ff', accentInk: '#041018', border: '#1c2a3d',
    },
    headingFont: "'Helvetica Neue', Arial, sans-serif",
    bodyFont: "'Segoe UI', Arial, sans-serif",
    seedTitle: 'Welcome to CircuitBrief',
    seedExcerpt: 'Technology explainers with enough depth to be useful and enough clarity to be read.',
  },
  {
    slug: 'health',
    name: 'Wellroot',
    tagline: 'Everyday health, sleep, and longevity.',
    description:
      'Wellroot covers everyday health: sleep, nutrition, movement, preventive care and healthy aging.',
    category: 'Health',
    layout: 'minimal',
    palette: {
      bg: '#f3f7f2', surface: '#ffffff', ink: '#13261c', muted: '#5d7265',
      accent: '#2e7d55', accentInk: '#ffffff', border: '#d6e3d9',
    },
    headingFont: "Georgia, 'Times New Roman', serif",
    bodyFont: "'Segoe UI', Arial, sans-serif",
    seedTitle: 'Welcome to Wellroot',
    seedExcerpt: 'Small, sustainable health habits backed by how the body actually works.',
  },
  {
    slug: 'food',
    name: 'SavorTable',
    tagline: 'Recipes, techniques, and kitchen confidence.',
    description:
      'SavorTable shares recipes, cooking techniques, ingredient guides and food culture for home cooks.',
    category: 'Food & Cooking',
    layout: 'magazine',
    palette: {
      bg: '#fbf3e8', surface: '#fffdf9', ink: '#33200f', muted: '#806a52',
      accent: '#c9502a', accentInk: '#ffffff', border: '#ecdcc6',
    },
    headingFont: "Georgia, 'Times New Roman', serif",
    bodyFont: "'Segoe UI', Arial, sans-serif",
    seedTitle: 'Welcome to SavorTable',
    seedExcerpt: 'Where recipe development meets practical kitchen advice.',
  },
  {
    slug: 'travel',
    name: 'RoamCompass',
    tagline: 'Smarter routes, richer trips.',
    description:
      'RoamCompass delivers destination guides, trip planning, budget travel and packing advice.',
    category: 'Travel',
    layout: 'bold',
    palette: {
      bg: '#eef6f6', surface: '#ffffff', ink: '#0c2b2c', muted: '#537273',
      accent: '#0e7c86', accentInk: '#ffffff', border: '#cfe3e3',
    },
    headingFont: "'Helvetica Neue', Arial, sans-serif",
    bodyFont: "'Segoe UI', Arial, sans-serif",
    seedTitle: 'Welcome to RoamCompass',
    seedExcerpt: 'Field-tested travel thinking, from packing lists to routes worth the detour.',
  },
  {
    slug: 'education',
    name: 'StudyForge',
    tagline: 'Learning science for students and lifelong learners.',
    description:
      'StudyForge turns learning research into study systems, note-taking methods and exam strategies.',
    category: 'Education',
    layout: 'minimal',
    palette: {
      bg: '#f5f4fb', surface: '#ffffff', ink: '#1c1840', muted: '#615b8a',
      accent: '#4a3fbf', accentInk: '#ffffff', border: '#ddd9f2',
    },
    headingFont: "Georgia, 'Times New Roman', serif",
    bodyFont: "'Segoe UI', Arial, sans-serif",
    seedTitle: 'Welcome to StudyForge',
    seedExcerpt: 'Practical study systems built on retrieval, spacing and deliberate practice.',
  },
  {
    slug: 'business',
    name: 'FoundryLedger',
    tagline: 'Practical playbooks for founders and marketers.',
    description:
      'FoundryLedger covers entrepreneurship, marketing, operations and growth for small teams and solo founders.',
    category: 'Business',
    layout: 'bold',
    palette: {
      bg: '#101217', surface: '#181c24', ink: '#f2f5fa', muted: '#98a4b8',
      accent: '#ff8a3d', accentInk: '#180c03', border: '#29303c',
    },
    headingFont: "'Helvetica Neue', Arial, sans-serif",
    bodyFont: "'Segoe UI', Arial, sans-serif",
    seedTitle: 'Welcome to FoundryLedger',
    seedExcerpt: 'Operating notes for people building companies and audiences.',
  },
  {
    slug: 'parenting',
    name: 'NestNotes',
    tagline: 'Calm, practical guidance for growing families.',
    description:
      'NestNotes offers practical parenting guidance on routines, development, learning and family wellbeing.',
    category: 'Parenting',
    layout: 'minimal',
    palette: {
      bg: '#f7f6ef', surface: '#ffffff', ink: '#26301f', muted: '#6c7761',
      accent: '#6f8f5c', accentInk: '#ffffff', border: '#e1e4d4',
    },
    headingFont: "Georgia, 'Times New Roman', serif",
    bodyFont: "'Segoe UI', Arial, sans-serif",
    seedTitle: 'Welcome to NestNotes',
    seedExcerpt: 'Thoughtful, low-stress parenting ideas for the everyday.',
  },
  {
    slug: 'home',
    name: 'HearthCraft',
    tagline: 'Home projects, organization, and design.',
    description:
      'HearthCraft covers home improvement, organizing systems, interiors and DIY projects.',
    category: 'Home & Living',
    layout: 'magazine',
    palette: {
      bg: '#f6f1ea', surface: '#fffdfa', ink: '#2a1c12', muted: '#7d6a5b',
      accent: '#94562f', accentInk: '#ffffff', border: '#e6d9cc',
    },
    headingFont: "Georgia, 'Times New Roman', serif",
    bodyFont: "'Segoe UI', Arial, sans-serif",
    seedTitle: 'Welcome to HearthCraft',
    seedExcerpt: 'Make the space you live in work better and feel better.',
  },
  {
    slug: 'pets',
    name: 'PawChronicle',
    tagline: 'Care, training, and health for companion animals.',
    description:
      'PawChronicle covers pet care, training, nutrition and animal health for dog and cat owners.',
    category: 'Pets',
    layout: 'magazine',
    palette: {
      bg: '#faf5fb', surface: '#ffffff', ink: '#2b1740', muted: '#7a6790',
      accent: '#7b3fa8', accentInk: '#ffffff', border: '#e8dcf0',
    },
    headingFont: "Georgia, 'Times New Roman', serif",
    bodyFont: "'Segoe UI', Arial, sans-serif",
    seedTitle: 'Welcome to PawChronicle',
    seedExcerpt: 'Better decisions for the animals who share our homes.',
  },
];

export const SITE_BY_SLUG = Object.fromEntries(SITES.map((s) => [s.slug, s]));
