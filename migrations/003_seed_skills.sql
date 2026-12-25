-- Ensure skills table exists (was originally created ad-hoc before migration chain)
CREATE TABLE IF NOT EXISTS skills (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name       text NOT NULL UNIQUE,
  category   text NOT NULL DEFAULT 'general',
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Add sort_order column to skills table for preserving display order
ALTER TABLE skills ADD COLUMN IF NOT EXISTS sort_order integer DEFAULT 0;

-- Seed the skills in the exact order they appeared on the homepage
-- Using ON CONFLICT to avoid duplicates if some already exist
INSERT INTO skills (name, category, sort_order) VALUES
  -- Core Web Tech
  ('HTML5',       'Core Web Tech',          1),
  ('CSS3',        'Core Web Tech',          2),
  ('SASS',        'Core Web Tech',          3),
  ('Javascript',  'Core Web Tech',          4),
  ('Typescript',  'Core Web Tech',          5),
  -- Frameworks & Libraries
  ('React',       'Frameworks & Libraries', 6),
  ('Angular',     'Frameworks & Libraries', 7),
  ('Next Js',     'Frameworks & Libraries', 8),
  ('jQuery',      'Frameworks & Libraries', 9),
  -- Backend & Runtime
  ('Node.js',     'Backend & Runtime',      10),
  ('GraphQL',     'Backend & Runtime',      11),
  -- Databases
  ('MySQL',       'Databases',              12),
  ('PostgreSQL',  'Databases',              13),
  ('MongoDB',     'Databases',              14),
  ('Supabase',    'Databases',              15),
  -- Styling Frameworks
  ('Tailwind',    'Styling Frameworks',     16),
  ('Bootstrap',   'Styling Frameworks',     17),
  -- Dev Tools
  ('Webpack',     'Dev Tools',              18),
  ('Vite',        'Dev Tools',              19),
  ('Git',         'Dev Tools',              20),
  -- Platforms & CMS
  ('WordPress',   'Platforms & CMS',        21),
  -- Cloud & Infra
  ('AWS',         'Cloud & Infra',          22),
  ('Azure',       'Cloud & Infra',          23),
  ('Cloudflare',  'Cloud & Infra',          24),
  -- Design & AI
  ('Figma',       'Design & AI',            25),
  ('OpenAI',      'Design & AI',            26)
ON CONFLICT (name) DO UPDATE SET
  category   = EXCLUDED.category,
  sort_order = EXCLUDED.sort_order;
