import type { ReactNode } from "react";
import {
  RiArchiveLine,
  RiArrowGoBackLine,
  RiCheckDoubleLine,
  RiInboxUnarchiveLine,
  RiMailAddLine,
  RiMailCheckLine,
  RiMailCloseLine,
  RiReplyLine,
  RiSparkling2Line,
} from "@remixicon/react";
import type { FeedEntryKind } from "@/lib/activity-feed";

// One icon per inquiry event type, plus the AI reply (PRD AI-27), for the dashboard's activity feed.
export const eventIcons: Record<FeedEntryKind, ReactNode> = {
  received: <RiMailAddLine />,
  reply_sent: <RiMailCheckLine />,
  reply_failed: <RiMailCloseLine />,
  marked_answered: <RiCheckDoubleLine />,
  marked_unanswered: <RiArrowGoBackLine />,
  archived: <RiArchiveLine />,
  restored: <RiInboxUnarchiveLine />,
  customer_replied: <RiReplyLine />,
  ai_replied: <RiSparkling2Line />,
};
