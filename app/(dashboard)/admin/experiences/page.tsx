"use client";

import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import AdminListPage from "@/components/admin/AdminListPage";
import { Briefcase } from "lucide-react";
import { format, parseISO } from "date-fns";

interface ExperienceRow {
  id: string;
  slug: string;
  title: string;
  company: string;
  role: string;
  startDate: string;
  endDate: string | null;
  createdAt: string;
}

export default function AdminExperiencesPage() {
  return (
    <AdminListPage<ExperienceRow>
      title="Experiences"
      description="Manage your work experiences"
      apiEndpoint="/api/admin/experiences"
      basePath="/admin/experiences"
      icon={Briefcase}
      getItemName={(e) => e.company}
      emptyCta="Add your first experience"
      columns={[
        {
          header: "Company",
          render: (e) => (
            <Link
              href={`/admin/experiences/${e.id}`}
              className="hover:text-primary flex items-center gap-2 font-medium transition-colors"
            >
              <Briefcase className="text-muted-foreground h-4 w-4" />
              <div>
                <div>{e.company}</div>
                <div className="text-muted-foreground text-xs">/{e.slug}</div>
              </div>
            </Link>
          ),
        },
        {
          header: "Role",
          render: (e) => <span>{e.role}</span>,
        },
        {
          header: "Period",
          render: (e) => (
            <span className="text-muted-foreground text-sm">
              {format(parseISO(e.startDate), "MMM yyyy")} —{" "}
              {e.endDate ? format(parseISO(e.endDate), "MMM yyyy") : "Present"}
            </span>
          ),
        },
        {
          header: "Status",
          render: (e) => (
            <Badge variant={e.endDate ? "secondary" : "default"}>
              {e.endDate ? "Past" : "Current"}
            </Badge>
          ),
        },
      ]}
    />
  );
}
