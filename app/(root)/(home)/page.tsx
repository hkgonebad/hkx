// app/(root)/(home)/page.tsx
export const revalidate = 60;
export const metadata = { alternates: { canonical: "/" } };

import BlogList from "@/components/BlogList";
import Experience from "@/components/Experience";
import Intro from "@/components/Intro";
import Projects from "@/components/Projects";
import Skills from "@/components/Skills";
import PageVisit from "@/components/easter-eggs/Visit";
import PageTransition from "@/components/animations/PageTransition";
import {
  getRecentPosts,
  getProjectsPage,
  getAllExperiences,
  getAllSkills,
} from "@/lib/content-service";

const Home = async () => {
  // Fetch only the cards shown on the home page.
  const [recentPosts, projectsPage, experiences, skills] = await Promise.all([
    getRecentPosts(),
    getProjectsPage(4, 0),
    getAllExperiences(),
    getAllSkills(),
  ]);

  return (
    <PageTransition>
      <PageVisit section="/" />
      <Intro />
      <Skills skills={skills} />
      <Projects
        count={4}
        showViewAll={true}
        portfolios={projectsPage.projects}
        filterByShow={true}
      />
      <Experience experiences={experiences} />
      <BlogList posts={recentPosts} />
    </PageTransition>
  );
};

export default Home;
