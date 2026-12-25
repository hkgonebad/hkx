"use client";

import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import AdminListPage from "@/components/admin/AdminListPage";
import { FileText } from "lucide-react";

interface BlogRow {
  id: string;
  slug: string;
  title: string;
  excerpt: string | null;
  published: boolean;
  readingTimeMinutes: number | null;
  createdAt: string;
}

export default function AdminBlogsPage() {
  return (
    <AdminListPage<BlogRow>
      title="Blogs"
      description="Manage your blog posts"
      apiEndpoint="/api/admin/blogs"
      basePath="/admin/blogs"
      icon={FileText}
      getItemName={(b) => b.title}
      columns={[
        {
          header: "Title",
          render: (b) => (
            <Link
              href={`/admin/blogs/${b.id}`}
              className="hover:text-primary flex items-center gap-2 font-medium transition-colors"
            >
              <FileText className="text-muted-foreground h-4 w-4" />
              <div>
                <div>{b.title}</div>
                <div className="text-muted-foreground text-xs">/{b.slug}</div>
              </div>
            </Link>
          ),
        },
        {
          header: "Status",
          render: (b) => (
            <Badge variant={b.published ? "default" : "secondary"}>
              {b.published ? "Published" : "Draft"}
            </Badge>
          ),
        },
        {
          header: "Reading Time",
          render: (b) => (
            <span className="text-muted-foreground">
              {b.readingTimeMinutes ? `${b.readingTimeMinutes} min` : "—"}
            </span>
          ),
        },
        {
          header: "Created",
          render: (b) => (
            <span className="text-muted-foreground">
              {new Date(b.createdAt).toLocaleDateString()}
            </span>
          ),
        },
      ]}
    />
  );
}
