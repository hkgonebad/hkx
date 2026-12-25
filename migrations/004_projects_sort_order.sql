-- Add sort_order column to projects for drag-to-reorder in admin
ALTER TABLE projects ADD COLUMN IF NOT EXISTS sort_order integer;

-- Set initial sort_order based on existing date ordering
WITH ranked AS (
  SELECT id, ROW_NUMBER() OVER (ORDER BY date DESC NULLS LAST, created_at DESC) AS rn
  FROM projects
)
UPDATE projects SET sort_order = ranked.rn FROM ranked WHERE projects.id = ranked.id;
