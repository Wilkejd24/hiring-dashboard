/**
 * The only file that imports `lucide-react` (DESIGN.md "Icons"). Every icon is
 * 1.75 stroke, `currentColor`, and `aria-hidden` unless a caller passes an
 * `aria-label` (icon-only buttons name the button instead).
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
  House as LucideHouse,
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
  ToggleLeft as LucideToggleLeft,
  X as LucideX,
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
export const House = make(LucideHouse, "House");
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
export const ToggleLeft = make(LucideToggleLeft, "ToggleLeft");
export const Video = make(LucideVideo, "Video");
export const X = make(LucideX, "X");
