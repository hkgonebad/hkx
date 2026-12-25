import { SITE_CONFIG } from "@/lib/constants";

const Footer = () => {
  const year = new Date().getFullYear();

  return (
    <footer className="border-t border-t-slate-200 dark:border-t-slate-800">
      <div className="py-4">
        <p className="text-center text-xs text-slate-500 dark:text-slate-400">
          © {SITE_CONFIG.copyrightStartYear}-{year}{" "}
          <span className="font-medium">{SITE_CONFIG.author.name}</span>
        </p>
      </div>
    </footer>
  );
};

export default Footer;
