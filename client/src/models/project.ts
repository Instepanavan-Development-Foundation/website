import { IBlog } from "./blog";
import { IContributor } from "./contributor";
import { IImage, IMediaFormat } from "./media";

export interface IProject {
  documentId: string;
  gatheredAmount: number | null;
  requiredAmount: number | null;
  defaultContact: string;
  fundraisingURL: string;
  hratSlug: string | null;
  events: string | TrustedHTML;
  name: string;
  description: string;
  slug: string;
  blogs: IBlog[];
  donationType: "recurring" | "one time";
  image: IImage;
  isFeatured: boolean;
  isMain: boolean;
  about: string;
  createdAt: string;
  isArchived: boolean;
  contributors?: IContributor[];
  slider: {
    images: IMediaFormat[];
    videoIframe: string;
  };
}
