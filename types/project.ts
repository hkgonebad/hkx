export interface IProject {
  id: string;
  title: string;
  date: string;
  modified: string;
  slug: string;
  content?: string;
  featuredImage: {
    node: {
      mediaItemUrl: string;
    };
  };
  project: {
    status: string;
    featured: boolean;
    show: boolean;
    staging: string;
    live: string;
    github: string;
    videos?: {
      node: {
        filePath: string;
      };
    }[];
  };
  portfolioCategories: {
    edges: {
      node: {
        id: string;
        slug: string;
        name: string;
      };
    }[];
  };
}
