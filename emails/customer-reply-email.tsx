import { Button, Heading, Hr, Text } from "@react-email/components";
import { EmailLayout, emailButtonStyle, emailColors } from "@/emails/components/email-layout";
import { renderEmail } from "@/lib/email/render";
import { en } from "@/lib/strings/en";

const t = en.emails.customerReply;

export type CustomerReplyEmailProps = {
  brand: string;
  businessName: string;
  customerName: string;
  /** The inquiry's subject. */
  subject: string;
  /** The start of the customer's new text, already shortened. Empty when the reply had no text. */
  replyPreview: string;
  /** Already formatted in the business timezone. */
  receivedAt: string;
  openUrl: string;
};

const label = { fontSize: 12, color: emailColors.muted, margin: "0 0 2px" } as const;
const value = { fontSize: 15, color: emailColors.text, margin: "0 0 14px" } as const;

// "A customer replied" (PRD NOT-4, Tech.md §8.2). Flowdesk-branded, never the full email: the
// conversation is read in Flowdesk. Customer text is rendered as text nodes, never as raw HTML.
export function CustomerReplyEmail(props: CustomerReplyEmailProps) {
  return (
    <EmailLayout
      brand={props.brand}
      preview={t.preview(props.customerName)}
      footer={t.footer(props.businessName)}
    >
      <Heading as="h1" style={{ fontSize: 22, fontWeight: 600, color: emailColors.text, margin: "0 0 20px" }}>
        {t.heading(props.customerName)}
      </Heading>

      <Text style={label}>{t.subjectLabel}</Text>
      <Text style={value}>{props.subject}</Text>

      <Text style={label}>{t.received}</Text>
      <Text style={value}>{props.receivedAt}</Text>

      <Hr style={{ borderColor: emailColors.border, margin: "6px 0 18px" }} />

      <Text
        style={{
          fontSize: 15,
          lineHeight: "22px",
          color: props.replyPreview ? emailColors.text : emailColors.muted,
          margin: "0 0 24px",
          whiteSpace: "pre-wrap",
        }}
      >
        {props.replyPreview || t.noText}
      </Text>

      <Button href={props.openUrl} style={emailButtonStyle}>
        {t.open}
      </Button>
    </EmailLayout>
  );
}

export const renderCustomerReplyEmail = (props: CustomerReplyEmailProps) =>
  renderEmail(<CustomerReplyEmail {...props} />);
