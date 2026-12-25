import { createHash } from "node:crypto";
import { PERSONAL_INFO, PROFESSIONAL_PROFILE } from "@/lib/constants";

export const BIO_TEXT = `${PERSONAL_INFO.name}, ${PROFESSIONAL_PROFILE.titles.general}. ${PERSONAL_INFO.tagline}. ${PERSONAL_INFO.longBio}`;
export const BIO_VERSION = createHash("sha256").update(BIO_TEXT).digest("hex");
