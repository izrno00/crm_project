import { Button, Heading, Text } from "@react-email/components";
import { EmailLayout, emailButtonStyle, emailColors } from "@/emails/components/email-layout";
import { renderEmail } from "@/lib/email/render";
import { en } from "@/lib/strings/en";

const t = en.emails.misdirectedReply;

export type MisdirectedReplyEmailProps = {
  brand: string;
  businessName: string;
  customerName: string;
  /** The inquiry's subject. */
  subject: string;
  openUrl: string;
};

const paragraph = { fontSize: 15, lineHeight: "22px", color: emailColors.text, margin: "0 0 14px" } as const;

// "Your email didn't reach {customer}" (PRD NOT-5, Tech.md §8.2): the owner answered their BCC copy
// from their own inbox, so the email went to Flowdesk's reply address instead of to the customer.
// It never repeats what the owner wrote.
export function MisdirectedReplyEmail(props: MisdirectedReplyEmailProps) {
  return (
    <EmailLayout
      brand={props.brand}
      preview={t.preview(props.customerName)}
      footer={t.footer(props.businessName)}
    >
      <Heading as="h1" style={{ fontSize: 22, fontWeight: 600, color: emailColors.text, margin: "0 0 20px" }}>
        {t.heading(props.customerName)}
      </Heading>

      <Text style={paragraph}>{t.body(props.customerName)}</Text>
      <Text style={paragraph}>{t.action}</Text>

      <Text style={{ fontSize: 12, color: emailColors.muted, margin: "8px 0 2px" }}>{t.subjectLabel}</Text>
      <Text style={{ ...paragraph, margin: "0 0 24px" }}>{props.subject}</Text>

      <Button href={props.openUrl} style={emailButtonStyle}>
        {t.open}
      </Button>
    </EmailLayout>
  );
}

export const renderMisdirectedReplyEmail = (props: MisdirectedReplyEmailProps) =>
  renderEmail(<MisdirectedReplyEmail {...props} />);
