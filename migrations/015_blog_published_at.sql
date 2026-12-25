ALTER TABLE public.blogs ADD COLUMN IF NOT EXISTS published_at timestamptz;

-- A backfill is not an edit. Keep existing sitemap dates and search versions.
ALTER TABLE public.blogs DISABLE TRIGGER update_blogs_updated_at;
UPDATE public.blogs SET published_at = coalesce(created_at, updated_at, now())
WHERE published = true AND published_at IS NULL;
ALTER TABLE public.blogs ENABLE TRIGGER update_blogs_updated_at;

CREATE OR REPLACE FUNCTION public.set_blog_published_at()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.published_at IS NOT NULL THEN
    NEW.published_at := OLD.published_at;
  ELSIF NEW.published THEN
    NEW.published_at := now();
  ELSE
    NEW.published_at := NULL;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS blogs_published_at ON public.blogs;
CREATE TRIGGER blogs_published_at
BEFORE INSERT OR UPDATE OF published, published_at ON public.blogs
FOR EACH ROW EXECUTE FUNCTION public.set_blog_published_at();
