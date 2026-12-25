-- Chat retrieval performance indexes
-- Apply after 001_initial.sql

CREATE INDEX IF NOT EXISTS idx_knowledge_base_source
  ON public.knowledge_base(source);

CREATE INDEX IF NOT EXISTS idx_knowledge_base_embedding_hnsw
  ON public.knowledge_base
  USING hnsw (embedding vector_cosine_ops);