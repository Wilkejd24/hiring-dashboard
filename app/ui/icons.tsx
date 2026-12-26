/**
 * The only file that imports `lucide-react` (DESIGN.md "Icons"). Every icon is
 * 1.75 stroke (heavier in the staff portal, `globals.css`), `currentColor`, and `aria-hidden` unless a caller passes an
 * `aria-label` (icon-only buttons name the button instead).
 * The logos of the modules, Home and Settings are at the end: our own drawings, not from the set.
 */
import {
  ArrowRight as LucideArrowRight,
  Bold as LucideBold,
  Bookmark as LucideBookmark,
  BriefcaseBusiness as LucideBriefcaseBusiness,
  Car as LucideCar,
  Calendar as LucideCalendar,
  Camera as LucideCamera,
  Upload as LucideUpload,
  ChartColumn as LucideChartColumn,
  ChartPie as LucideChartPie,
  ClipboardCheck as LucideClipboardCheck,
  Check as LucideCheck,
  ChevronDown as LucideChevronDown,
  ChevronLeft as LucideChevronLeft,
  ChevronRight as LucideChevronRight,
  Clock as LucideClock,
  Columns3 as LucideColumns3,
  Download as LucideDownload,
  Ellipsis as LucideEllipsis,
  Megaphone as LucideMegaphone,
  Trash2 as LucideTrash2,
  ExternalLink as LucideExternalLink,
  Hammer as LucideHammer,
  Heading as LucideHeading,
  Heart as LucideHeart,
  Inbox as LucideInbox,
  Link as LucideLink,
  List as LucideList,
  ListFilter as LucideListFilter,
  ListOrdered as LucideListOrdered,
  Mail as LucideMail,
  MapPin as LucideMapPin,
  NotebookPen as LucideNotebookPen,
  Phone as LucidePhone,
  Plus as LucidePlus,
  RefreshCw as LucideRefreshCw,
  Search as LucideSearch,
  Settings as LucideSettings,
  Share2 as LucideShare2,
  Star as LucideStar,
  TriangleAlert as LucideTriangleAlert,
  Users as LucideUsers,
  BookOpen as LucideBookOpen,
  ChevronUp as LucideChevronUp,
  Church as LucideChurch,
  Copy as LucideCopy,
  FileText as LucideFileText,
  ListTodo as LucideListTodo,
  Folder as LucideFolder,
  KeyRound as LucideKeyRound,
  Palette as LucidePalette,
  PencilRuler as LucidePencilRuler,
  Pin as LucidePin,
  Receipt as LucideReceipt,
  ShieldCheck as LucideShieldCheck,
  Wallet as LucideWallet,
  Globe as LucideGlobe,
  ListChecks as LucideListChecks,
  Mic as LucideMic,
  Monitor as LucideMonitor,
  Printer as LucidePrinter,
  Video as LucideVideo,
  type LucideProps,
  Compass as LucideCompass,
  EllipsisVertical as LucideEllipsisVertical,
  Share as LucideShare,
  Smartphone as LucideSmartphone,
  SquarePlus as LucideSquarePlus,
  ToggleRight as LucideToggleRight,
  X as LucideX,
  Paperclip as LucidePaperclip,
  Lightbulb as LucideLightbulb,
  ImagePlus as LucideImagePlus,
  FilePlus as LucideFilePlus,
} from "lucide-react";

export type IconProps = Omit<LucideProps, "ref">;

function make(Icon: React.ComponentType<LucideProps>, name: string) {
  const Wrapped = ({ size = 16, strokeWidth = 1.75, ...rest }: IconProps) => {
    const labelled = rest["aria-label"] !== undefined;
    return <Icon size={size} strokeWidth={strokeWidth} aria-hidden={labelled ? undefined : true} focusable="false" {...rest} />;
  };
  Wrapped.displayName = name;
  return Wrapped;
}

export const ArrowRight = make(LucideArrowRight, "ArrowRight");
export const Bold = make(LucideBold, "Bold");
export const Bookmark = make(LucideBookmark, "Bookmark");
export const ChartColumn = make(LucideChartColumn, "ChartColumn");
export const ChartPie = make(LucideChartPie, "ChartPie");
export const ClipboardCheck = make(LucideClipboardCheck, "ClipboardCheck");
export const BriefcaseBusiness = make(LucideBriefcaseBusiness, "BriefcaseBusiness");
export const Car = make(LucideCar, "Car");
export const Calendar = make(LucideCalendar, "Calendar");
export const Check = make(LucideCheck, "Check");
export const ChevronDown = make(LucideChevronDown, "ChevronDown");
export const ChevronLeft = make(LucideChevronLeft, "ChevronLeft");
export const ChevronRight = make(LucideChevronRight, "ChevronRight");
export const Clock = make(LucideClock, "Clock");
export const Columns3 = make(LucideColumns3, "Columns3");
export const Download = make(LucideDownload, "Download");
export const Ellipsis = make(LucideEllipsis, "Ellipsis");
export const Megaphone = make(LucideMegaphone, "Megaphone");
export const Trash2 = make(LucideTrash2, "Trash2");
export const ExternalLink = make(LucideExternalLink, "ExternalLink");
export const Heading = make(LucideHeading, "Heading");
export const Inbox = make(LucideInbox, "Inbox");
export const Link = make(LucideLink, "Link");
export const List = make(LucideList, "List");
export const ListFilter = make(LucideListFilter, "ListFilter");
export const ListOrdered = make(LucideListOrdered, "ListOrdered");
export const Mail = make(LucideMail, "Mail");
export const MapPin = make(LucideMapPin, "MapPin");
export const NotebookPen = make(LucideNotebookPen, "NotebookPen");
export const Phone = make(LucidePhone, "Phone");
export const Plus = make(LucidePlus, "Plus");
export const Search = make(LucideSearch, "Search");
export const Settings = make(LucideSettings, "Settings");
export const Share2 = make(LucideShare2, "Share2");
export const Star = make(LucideStar, "Star");
export const TriangleAlert = make(LucideTriangleAlert, "TriangleAlert");
export const Hammer = make(LucideHammer, "Hammer");
export const Heart = make(LucideHeart, "Heart");
export const RefreshCw = make(LucideRefreshCw, "RefreshCw");
export const Users = make(LucideUsers, "Users");
export const BookOpen = make(LucideBookOpen, "BookOpen");
export const ChevronUp = make(LucideChevronUp, "ChevronUp");
export const Church = make(LucideChurch, "Church");
export const Copy = make(LucideCopy, "Copy");
export const FileText = make(LucideFileText, "FileText");
export const ListTodo = make(LucideListTodo, "ListTodo");
export const Folder = make(LucideFolder, "Folder");
export const KeyRound = make(LucideKeyRound, "KeyRound");
export const Palette = make(LucidePalette, "Palette");
export const PencilRuler = make(LucidePencilRuler, "PencilRuler");
export const Pin = make(LucidePin, "Pin");
export const Receipt = make(LucideReceipt, "Receipt");
export const Camera = make(LucideCamera, "Camera");
export const Upload = make(LucideUpload, "Upload");
export const ShieldCheck = make(LucideShieldCheck, "ShieldCheck");
export const Wallet = make(LucideWallet, "Wallet");
export const Globe = make(LucideGlobe, "Globe");
export const ListChecks = make(LucideListChecks, "ListChecks");
export const Mic = make(LucideMic, "Mic");
export const Monitor = make(LucideMonitor, "Monitor");
export const Printer = make(LucidePrinter, "Printer");
export const Compass = make(LucideCompass, "Compass");
export const EllipsisVertical = make(LucideEllipsisVertical, "EllipsisVertical");
export const Share = make(LucideShare, "Share");
export const Smartphone = make(LucideSmartphone, "Smartphone");
export const SquarePlus = make(LucideSquarePlus, "SquarePlus");
export const ToggleRight = make(LucideToggleRight, "ToggleRight");
export const Video = make(LucideVideo, "Video");
export const X = make(LucideX, "X");

/**
 * Story 19.23: the logos of the modules, Home and Settings, drawn the way the church's symbol is (DESIGN.md "Module
 * logos"): one solid shape on a 24 grid, its details cut out. The one place that holds them; a module without one
 * fails typecheck. Pages inside a module keep the line icons above.
 */
const LOGO_PATHS = {
  home: "M3 9.15 12 1.5 16.6 5.41V2.5H20V8.3L21 9.15V19.5A3 3 0 0 1 18 22.5H13.6V14.5H10.4V22.5H6A3 3 0 0 1 3 19.5Z",
  hiring: "M8.25 1.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9ZM15 1.5a4.5 4.5 0 0 1 0 9ZM1 22.5V19.5A7.25 7.25 0 0 1 8.25 12.25H15.5V22.5ZM17.5 12.25A5.5 5.5 0 0 1 23 17.75V22.5H17.5Z",
  onboarding: "M8.3 4.8V3A2 2 0 0 1 10.3 1H15.7V4.8ZM3 6A3 3 0 0 1 6 3H6.9V6.2H17.1V3H21V20A3 3 0 0 1 18 23H6A3 3 0 0 1 3 20ZM6.55 14.65 10.8 18.91 17.75 11.95 15.85 10.05 10.8 15.09 8.45 12.75Z",
  receipts: "M3.5 4.5A3.5 3.5 0 0 1 7 1H20.5V23L17.67 20.4 14.83 23 12 20.4 9.17 23 6.33 20.4 3.5 23ZM11 4.2V5.6H10.2A3.2 3.2 0 0 0 10.2 12H11V14.4H8V16.4H11V17.8H13V16.4H13.8A3.2 3.2 0 0 0 13.8 10H13V7.6H16V5.6H13V4.2ZM11 7.6V10H10.2A1.2 1.2 0 0 1 10.2 7.6ZM13 12V14.4H13.8A1.2 1.2 0 0 0 13.8 12Z",
  communications: "M8.3 7.25V15H5.4A3.875 3.875 0 0 1 5.4 7.25ZM10.6 7.25H11L22.5 1.5V20.5L11 15H10.6ZM4 16.7H8.3V22.8H7A3 3 0 0 1 4 19.8Z",
  settings: "M10.15 4.32L10.15 1 13.85 1 13.85 4.32A7.9 7.9 0 0 1 16.12 5.26L18.47 2.91 21.09 5.53 18.74 7.88A7.9 7.9 0 0 1 19.68 10.15L23 10.15 23 13.85 19.68 13.85A7.9 7.9 0 0 1 18.74 16.12L21.09 18.47 18.47 21.09 16.12 18.74A7.9 7.9 0 0 1 13.85 19.68L13.85 23 10.15 23 10.15 19.68A7.9 7.9 0 0 1 7.88 18.74L5.53 21.09 2.91 18.47 5.26 16.12A7.9 7.9 0 0 1 4.32 13.85L1 13.85 1 10.15 4.32 10.15A7.9 7.9 0 0 1 5.26 7.88L2.91 5.53 5.53 2.91 7.88 5.26A7.9 7.9 0 0 1 10.15 4.32zM12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z",
} as const;

export type LogoProps = { size?: number; className?: string };

function logo(name: keyof typeof LOGO_PATHS) {
  const Logo = ({ size = 20, className }: LogoProps) => (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" width={size} height={size} fill="currentColor" className={className} data-logo={name}>
      <path fillRule="evenodd" d={LOGO_PATHS[name]} />
    </svg>
  );
  Logo.displayName = `Logo(${name})`;
  return Logo;
}

export const LOGO = {
  home: logo("home"),
  hiring: logo("hiring"),
  onboarding: logo("onboarding"),
  receipts: logo("receipts"),
  communications: logo("communications"),
  settings: logo("settings"),
};
export const Paperclip = make(LucidePaperclip, "Paperclip");
export const Lightbulb = make(LucideLightbulb, "Lightbulb");
export const ImagePlus = make(LucideImagePlus, "ImagePlus");
export const FilePlus = make(LucideFilePlus, "FilePlus");
