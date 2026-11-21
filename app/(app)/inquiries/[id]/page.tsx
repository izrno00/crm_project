import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ArchivedBanner } from "@/components/app/inquiry-detail/archived-banner";
import { DetailHeader } from "@/components/app/inquiry-detail/detail-header";
import { DetailSkeleton } from "@/components/app/inquiry-detail/detail-skeleton";
import { InquiryThread } from "@/components/app/inquiry-detail/inquiry-timeline";
import { MarkRead } from "@/components/app/inquiry-detail/mark-read";
import { ReplyComposer } from "@/components/app/inquiry-detail/reply-composer";
import { CustomerCard, DetailsCard } from "@/components/app/inquiry-detail/side-cards";
import { requireBusiness } from "@/lib/dal";
import { inquiriesHref, type InquiryListParams } from "@/lib/inquiry-list";
import { listQuery, parseBackParams } from "@/lib/inquiry-nav";
import { getInquiryDetail } from "@/lib/queries/inquiry-detail";
import { en } from "@/lib/strings/en";

export const metadata: Metadata = { title: "Inquiry" };

// The page itself stays synchronous (Tech.md §3): it never awaits the route or search params. Both
// are read behind the Suspense boundary, so the loading skeleton is part of the static shell.
export default function InquiryDetailPage({ params, searchParams }: PageProps<"/inquiries/[id]">) {
  const id = params.then((p) => p.id);
  // `back` holds the list view the owner came from (lib/inquiry-nav.ts).
  const view = searchParams.then((raw) => parseBackParams(raw.back));

  return (
    <Suspense fallback={<DetailSkeleton />}>
      <InquiryDetailView id={id} view={view} />
    </Suspense>
  );
}

async function InquiryDetailView({
  id,
  view,
}: {
  id: Promise<string>;
  view: Promise<InquiryListParams>;
}) {
  const [inquiryId, listView] = await Promise.all([id, view]);
  const { business } = await requireBusiness();

  // null = not found, not a valid id, or another business's inquiry (RLS hides it).
  const inquiry = await getInquiryDetail(inquiryId);
  if (!inquiry) notFound();

  return (
    // From lg up the page fills the screen below the app header (3.5rem) and the page padding (2 × 2rem),
    // so the chat window takes the height left under the page header and scrolls inside itself.
    <div className="flex flex-col gap-6 lg:h-[calc(100svh-7.5rem)] lg:min-h-[40rem]">
      <DetailHeader
        inquiry={inquiry}
        backHref={inquiriesHref(listView)}
        backQuery={listQuery(listView)}
      />

      {inquiry.isArchived ? <ArchivedBanner id={inquiry.id} /> : null}

      <div className="grid gap-6 lg:min-h-0 lg:flex-1 lg:grid-cols-[minmax(0,1fr)_20rem] lg:grid-rows-[minmax(0,1fr)]">
        {/* Keyed by inquiry, so the thread's captured "New" marker never carries over to another one.
            Any number of replies (PRD REP-11): the composer is docked at the bottom of the chat window,
            also after a failed reply (which keeps its own Retry), but never on an archived inquiry,
            which is read-only (PRD DET-5). */}
        <InquiryThread
          key={`thread-${inquiry.id}`}
          inquiry={inquiry}
          timeZone={business.timezone}
          footer={
            inquiry.isArchived ? (
              <p className="px-5 py-4 text-sm text-muted-foreground">{en.inquiries.detail.composer.archived}</p>
            ) : (
              <ReplyComposer key={inquiry.id} inquiryId={inquiry.id} customerName={inquiry.customerName} />
            )
          }
        />

        <div className="flex flex-col gap-4 lg:self-start">
          <CustomerCard inquiry={inquiry} />
          <DetailsCard inquiry={inquiry} timeZone={business.timezone} />
        </div>
      </div>

      {inquiry.isUnread ? <MarkRead id={inquiry.id} /> : null}
    </div>
  );
}
