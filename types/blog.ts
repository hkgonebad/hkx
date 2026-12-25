// types/blog.ts
export interface Post {
  draft?: boolean;
  featured?: boolean;
  slug: string;
  title: string;
  content: string;
  excerpt: string;
  seoTitle?: string;
  seoDescription?: string;
  date: string;
  modified?: string;
  author?: {
    node: {
      name: string;
    };
  };
  featuredImage?: {
    node: {
      sourceUrl: string;
      altText: string;
    };
  };
}
