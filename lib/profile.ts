import { calculateExperience } from "@/lib/constants";

export interface ProfileExperience {
  slug: string;
  title?: string;
  company: string;
  role: string;
  startDate: string;
  endDate?: string | null;
}

export interface ProfileFacts {
  currentRole: string | null;
  currentCompany: string | null;
  currentStartDate?: string;
  skillRows?: { name: string; category: string }[];
  yearsExperience: number;
  skills: string[];
}

/** Build shared profile facts from the current public experience and skill rows. */
export function buildProfileFacts(
  experiences: ProfileExperience[],
  skills: string[],
  asOf = new Date()
): ProfileFacts {
  const current = experiences
    .filter((experience) => {
      const start = Date.parse(experience.startDate);
      return !experience.endDate && Number.isFinite(start) && start <= asOf.getTime();
    })
    .sort((a, b) => Date.parse(b.startDate) - Date.parse(a.startDate))[0];

  return {
    currentRole: current?.role || null,
    currentCompany: current?.company || null,
    currentStartDate: current?.startDate,
    yearsExperience: calculateExperience(asOf),
    skills: [...new Set(skills.map((skill) => skill.trim()).filter(Boolean))],
  };
}
