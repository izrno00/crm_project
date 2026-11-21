// All user-facing copy lives here so the UI can be translated later (Tech.md §12).

export const en = {
  brand: "Flowdesk",

  validation: {
    emailRequired: "Enter your email address.",
    emailInvalid: "Enter a valid email address.",
    passwordRequired: "Enter your password.",
    passwordTooShort: "Use at least 8 characters.",
    passwordTooLong: "Use at most 72 characters.",
    passwordNeedsLetter: "Include at least one letter.",
    passwordNeedsDigit: "Include at least one number.",
    passwordMismatch: "The passwords don't match.",
    currentPasswordRequired: "Enter your current password.",
    nameRequired: "Enter your name.",
    nameTooLong: "Use at most 200 characters.",
    emailUnchanged: "That is already your login email.",
    passwordUnchanged: "Choose a password that is different from your current one.",
    replyRequired: "Write a reply first.",
    replyTooLong: (max: number) => `Use at most ${max.toLocaleString("en-GB")} characters.`,
    senderNameRequired: "Enter a sender name.",
    senderNameTooLong: "Use at most 200 characters.",
    signatureTooLong: (max: number) => `Use at most ${max.toLocaleString("en-GB")} characters.`,
    aiFieldTooLong: (max: number) => `Use at most ${max.toLocaleString("en-GB")} characters.`,
    aiFieldRequired: "Fill this in to use AI replies.",
    aiDelayInvalid: "Choose a reply delay from the list.",
    aiFollowUpsInvalid: "Choose how many follow-ups to send.",
    aiSampleNameTooLong: "Use a customer name of at most 200 characters, on one line.",
    aiSampleSubjectRequired: "Enter a subject for the sample inquiry.",
    aiSampleSubjectTooLong: "Use a subject of at most 200 characters.",
    aiSampleSubjectInvalid: "Write the subject on one line.",
    aiSampleMessageRequired: "Enter a message for the sample inquiry.",
    aiSampleMessageTooLong: "Use a message of at most 5,000 characters.",
    aiSampleMessageInvalid: "The message contains characters that aren't allowed.",
  },

  auth: {
    login: {
      title: "Sign in",
      description: "Use your email and password to open your dashboard.",
      email: "Email",
      password: "Password",
      submit: "Sign in",
      forgot: "Forgot password?",
      invalidCredentials: "Incorrect email or password.",
      rateLimited: "Too many attempts. Wait a few minutes and try again.",
      generic: "Something went wrong. Please try again.",
      errors: {
        link_invalid:
          "That link is invalid or has expired. Request a new one, or ask your administrator to resend your invitation.",
        no_business:
          "Your account isn't linked to a business yet. Contact your administrator.",
      },
    },
    forgot: {
      title: "Forgot your password?",
      description: "Enter your email and we'll send you a link to set a new one.",
      email: "Email",
      submit: "Send reset link",
      back: "Back to sign in",
      sent: "If an account exists for that email, we sent a link to reset the password.",
    },
    updatePassword: {
      title: "Set a new password",
      description: "Choose a new password for your account.",
      password: "New password",
      confirm: "Confirm new password",
      submit: "Update password",
      hint: "At least 8 characters, with letters and numbers.",
    },
    acceptInvite: {
      title: "Welcome to Flowdesk",
      description: "Set your name and a password to finish creating your account.",
      name: "Full name",
      password: "Password",
      confirm: "Confirm password",
      submit: "Create account",
      hint: "At least 8 characters, with letters and numbers.",
    },
    signOut: "Sign out",
    loading: "Loading…",
    sessionExpired: "Your session has expired. Sign in again to continue.",
  },

  notices: {
    password_updated: "Your password was updated.",
    email_change_partial:
      "Almost done: confirm the link we sent to your other address to finish changing your email.",
    email_changed: "Your login email was changed.",
    inquiry_deleted: "Inquiry deleted.",
    customer_deleted: "Customer and all of their inquiries deleted.",
    inquiry_marked_unread: "Marked as unread.",
  },

  account: {
    title: "Account",
    description: "Manage your name, login email and password.",
    name: {
      title: "Name",
      description: "This name is shown in the app and used in your reply signature.",
      label: "Full name",
      submit: "Save name",
      saved: "Your name was saved.",
    },
    email: {
      title: "Login email",
      description:
        "You sign in with this address. To change it, confirm the link we send to both your current and your new address.",
      current: "Current email",
      label: "New email",
      submit: "Change email",
      sent: "We sent a confirmation link to your current and your new address. Open both to finish the change.",
      pending: (email: string) => `Change to ${email} is waiting for confirmation from both addresses.`,
    },
    password: {
      title: "Password",
      description: "Choose a new password. You'll need your current one.",
      current: "Current password",
      new: "New password",
      confirm: "Confirm new password",
      submit: "Change password",
      saved: "Your password was changed.",
      currentWrong: "That isn't your current password.",
    },
    errors: {
      generic: "Something went wrong. Please try again.",
      rateLimited: "Too many attempts. Wait a few minutes and try again.",
      emailTaken: "That email can't be used.",
    },
  },

  nav: {
    dashboard: "Dashboard",
    inquiries: "Inquiries",
    automations: "Automations",
    settings: "Settings",
    toggleTheme: "Toggle theme",
    openMenu: "Account menu",
    signedInAs: "Signed in as",
    mainNavigation: "Main navigation",
  },

  status: {
    new: "New",
    awaiting: "Awaiting response",
    answered: "Answered",
  },

  time: {
    justNow: "just now",
    minutes: (n: number) => (n === 1 ? "1 minute" : `${n} minutes`),
    hours: (n: number) => (n === 1 ? "1 hour" : `${n} hours`),
    days: (n: number) => (n === 1 ? "1 day" : `${n} days`),
    ago: (age: string) => `${age} ago`,
    today: "Today",
    yesterday: "Yesterday",
  },

  // Public intake API (Tech.md §7). These messages are shown to website visitors.
  intake: {
    errors: {
      invalid_body: "We couldn't read that submission.",
      validation_failed: "Some fields are missing or invalid.",
      invalid_form_key: "This form isn't set up to accept messages.",
      origin_not_allowed: "This website isn't allowed to send messages through this form.",
      payload_too_large: "That submission is too large.",
      unsupported_media_type: "That content type isn't supported.",
      rate_limited: "Too many submissions. Please wait a few minutes and try again.",
      server_error: "Something went wrong on our side. Please try again later.",
    },
    fields: {
      nameRequired: "Enter your name.",
      nameTooLong: "Use at most 200 characters.",
      nameInvalid: "Remove line breaks and special characters.",
      emailRequired: "Enter your email address.",
      emailInvalid: "Enter a valid email address.",
      emailTooLong: "Use at most 254 characters.",
      subjectRequired: "Enter a subject.",
      subjectTooLong: "Use at most 200 characters.",
      subjectInvalid: "Remove line breaks from the subject.",
      messageRequired: "Enter a message.",
      messageTooLong: "Use at most 5000 characters.",
      messageInvalid: "Remove special characters from the message.",
    },
  },

  // Fallback page for plain HTML forms with no redirect page of their own (PRD INT-7).
  formResult: {
    successTitle: "Thank you!",
    successBody: "Your message was sent. The business will get back to you by email.",
    errorTitle: "We couldn't send your message",
    fieldsIntro: "Please check these fields:",
    fieldLabels: {
      name: "Name",
      email: "Email",
      subject: "Subject",
      message: "Message",
    },
    unknownError: "Something went wrong. Please go back and try again.",
    back: "Go back",
  },

  dashboard: {
    title: "Dashboard",
    welcome: (business: string) => `Here's what's happening at ${business}.`,
    unread: "Unread",
    stats: {
      total: { label: "Total inquiries", hint: "All time, archived excluded" },
      new: { label: "New", hint: "Unanswered, waiting under 48 hours" },
      awaiting: {
        label: "Awaiting response",
        hint: "Unanswered for 48 hours or more since the customer's last message",
      },
      answered: { label: "Answered", hint: "Replied to or marked as answered" },
    },
    chart: {
      title: "Activity",
      description: "Inquiries received per day this week, Monday to Sunday",
      series: "Inquiries",
      summary: (total: number) =>
        total === 1 ? "1 inquiry this week" : `${total} inquiries this week`,
    },
    recent: {
      title: "Recent inquiries",
      description: "The 5 most recent to arrive",
      empty: "No inquiries to show.",
      viewAll: "View all inquiries",
    },
    attention: {
      title: "Needs attention",
      description: "Unanswered inquiries, waiting longest first",
      empty: "You're all caught up. Every inquiry has an answer.",
      viewAll: "View all unanswered",
      waiting: (age: string) => `Waiting ${age}`,
    },
    feed: {
      title: "Recent activity",
      description: "The latest events across your inquiries",
      empty: "Activity will appear here as inquiries come in.",
      unknownCustomer: "a customer",
      events: {
        received: (name: string) => `New inquiry from ${name}`,
        reply_sent: (name: string) => `Reply sent to ${name}`,
        reply_failed: (name: string) => `Reply to ${name} failed to send`,
        marked_answered: (name: string) => `Marked ${name}'s inquiry as answered`,
        marked_unanswered: (name: string) => `Marked ${name}'s inquiry as unanswered`,
        archived: (name: string) => `Archived ${name}'s inquiry`,
        restored: (name: string) => `Restored ${name}'s inquiry`,
        customer_replied: (name: string) => `${name} replied`,
        ai_replied: (name: string) => `AI replied to ${name}`,
      },
    },
    empty: {
      title: "No inquiries yet",
      description:
        "Inquiries appear here as soon as someone submits the contact form on your connected website. Once your form is connected, send a test message to see it arrive.",
    },
    loadError: "We couldn't load this section. Refresh the page to try again.",
  },

  appError: {
    title: "Something went wrong",
    description: "We couldn't load this page. Try again, and if it keeps happening, contact your administrator.",
    retry: "Try again",
  },

  inquiries: {
    listTitle: "Inquiries",
    detailTitle: "Inquiry",
    backToInquiries: "Back to inquiries",

    // The detail page (PRD §5.5, Tech.md §11.4).
    detail: {
      back: "Inquiries",
      backLabel: "Back to the list of inquiries",
      archivedBadge: "Archived",
      notFound: {
        title: "Inquiry not found",
        description:
          "This inquiry doesn't exist or has been deleted. Check the link, or go back to your inquiries.",
      },
      banner: {
        title: "This inquiry is archived",
        description:
          "It is hidden from your inquiry list and from the dashboard numbers. Restore it to change its status.",
      },
      actions: {
        label: "Inquiry actions",
        more: "More actions",
        markAnswered: "Mark as answered",
        markUnanswered: "Mark as unanswered",
        markUnread: "Mark as unread",
        archive: "Archive",
        restore: "Restore",
        deleteInquiry: "Delete inquiry",
        deleteCustomer: "Delete customer",
        working: "Working…",
      },
      toasts: {
        answered: "Marked as answered.",
        unanswered: "Marked as unanswered.",
        archived: "Inquiry archived.",
        restored: "Inquiry restored.",
        replySent: "Reply sent.",
        replyFailed: (reason: string) => `Reply not sent. ${reason}`,
      },
      errors: {
        generic: "Something went wrong. Please try again.",
        notFound: "This inquiry no longer exists.",
        alreadyAnswered: "This inquiry was already answered.",
        cannotUnanswer:
          "This can't be undone because the inquiry was answered with an email reply.",
        alreadyArchived: "This inquiry was already archived.",
        notArchived: "This inquiry isn't archived.",
        alreadySent: "This reply was already submitted. Reload the page to see it.",
        archivedReadOnly: "This inquiry is archived. Restore it first.",
        cannotRetry: "This reply can't be sent again right now. Reload the page to see its status.",
      },
      deleteInquiryDialog: {
        title: "Delete this inquiry?",
        description: (messages: number) =>
          `This permanently deletes the inquiry and its history${
            messages > 0 ? `, including ${messages === 1 ? "1 message" : `${messages} messages`}` : ""
          }. This can't be undone.`,
        confirm: "Delete inquiry",
        cancel: "Cancel",
      },
      deleteCustomerDialog: {
        title: (name: string) => `Delete ${name || "this customer"}?`,
        description: (email: string, inquiries: number, messages: number) =>
          `This permanently deletes ${email} and everything linked to them: ${
            inquiries === 1 ? "1 inquiry" : `${inquiries} inquiries`
          } and ${messages === 1 ? "1 message" : `${messages} messages`}. This can't be undone.`,
        confirm: "Delete customer",
        cancel: "Cancel",
      },
      composer: {
        label: "Your reply",
        placeholder: (name: string) => `Write your reply to ${name || "the customer"}…`,
        counter: (length: number, max: number) =>
          `${length.toLocaleString("en-GB")} / ${max.toLocaleString("en-GB")}`,
        send: "Send reply",
        sendHint: "Send (Ctrl+Enter)",
        sending: "Sending…",
        archived: "This inquiry is archived. Restore it to reply.",
      },
      timeline: {
        label: "Conversation",
        customerWrote: (name: string) => `${name || "The customer"} wrote:`,
        youWrote: "You wrote:",
        newMarker: "New",
        states: {
          sent: "Sent",
          failed: "Failed",
          sending: "Sending…",
          unknown: "Unknown",
        },
        unknownHelp: "This reply may not have been sent. Check before trying again.",
        inbound: {
          noText: "(No message text)",
          sentFrom: (address: string) => `Sent from ${address}`,
          attachments: (names: readonly string[]) =>
            `${names.length === 1 ? "1 attachment" : `${names.length} attachments`} not imported: ${names.join(", ")}`,
          truncated: "This message was shortened because it was very long",
        },
        retry: "Retry",
        retrying: "Sending…",
        events: {
          marked_answered: "Marked as answered manually",
          marked_unanswered: "Marked as unanswered",
          archived: "Archived",
          restored: "Restored",
        },
        restoredByCustomer: "Restored because the customer replied",
        // AI replies and follow-ups (PRD DET-4g, Tech.md §18.6).
        ai: {
          // Which AI message an entry is about, as it starts a sentence ("AI follow-up 1 cancelled: …").
          names: {
            reply: "AI reply",
            follow_up_1: "AI follow-up 1",
            follow_up_2: "AI follow-up 2",
          },
          // Said to screen readers before an AI bubble (the colour shows it to everyone else).
          wrote: {
            reply: "AI wrote:",
            follow_up_1: "AI follow-up 1:",
            follow_up_2: "AI follow-up 2:",
          },
          // The status line under a sent AI message.
          sentBy: {
            reply: "Sent by AI",
            follow_up_1: "Follow-up 1 by AI",
            follow_up_2: "Follow-up 2 by AI",
          },
          // A failed AI message whose job will try again (PRD AI-24); not final, so not red.
          willRetry: "Flowdesk will try again automatically",
          // The row after the last entry while an AI message is still to come (PRD DET-4g).
          scheduled: (name: string, when: string) => `${name} scheduled for ${when}`,
          writing: {
            reply: "AI is writing the reply…",
            follow_up_1: "AI is writing follow-up 1…",
            follow_up_2: "AI is writing follow-up 2…",
          },
          sending: {
            reply: "AI is sending the reply…",
            follow_up_1: "AI is sending follow-up 1…",
            follow_up_2: "AI is sending follow-up 2…",
          },
          cancel: "Cancel",
          cancelDialog: {
            title: (name: string) => `Cancel this ${name}?`,
            description: "It won't be scheduled again.",
            keep: "Keep it",
            confirm: (name: string) => `Cancel ${name}`,
          },
          cancelled: (name: string) => `${name} cancelled.`,
          alreadyDone: "This AI message was already sent or cancelled.",
          // Chips for AI messages that were not sent (PRD DET-4g, AI-19, AI-25). The first reply says
          // "AI didn't reply"; a follow-up names itself.
          skipped: {
            reply: "AI didn't reply",
            follow_up_1: "AI didn't send follow-up 1",
            follow_up_2: "AI didn't send follow-up 2",
          },
          skipReasons: {
            daily_limit: "daily AI limit reached",
            ai_refused: "the AI declined to write it",
          },
          cancelledChip: (name: string) => `${name} cancelled`,
          cancelReasons: {
            manual_reply: "you replied",
            manual_message: "you sent a message",
            customer_reply: "the customer replied",
            marked_answered: "marked as answered",
            archived: "inquiry archived",
            owner_cancelled: "you cancelled it",
            ai_turned_off: "AI replies turned off",
            business_suspended: "business suspended",
            follow_ups_reduced: "follow-ups setting lowered",
          },
          failedChip: (name: string) => `${name} failed`,
          // "AI reply cancelled" + ": you replied".
          withReason: (text: string, reason: string | null) => (reason ? `${text}: ${reason}` : text),
          // Plain-language reasons for an AI message that could not be written (PRD AI-24). The
          // raw error is stored in `ai_jobs.error_message` but never shown (Tech.md §14).
          errors: {
            unavailable: "The AI service couldn't be reached.",
            busy: "The AI service was too busy.",
            tooLong: "The AI's text was too long to send.",
            invalidOutput: "The AI's answer couldn't be used.",
            refused: "The AI declined to write this message.",
            config: "AI replies aren't set up correctly. Contact your administrator.",
            general: "The AI couldn't write this message.",
          },
        },
      },
      customer: {
        heading: "Customer",
        email: "Email",
      },
      info: {
        heading: "Details",
        status: "Status",
        received: "Received",
        lastActivity: "Last activity",
        website: "Website",
        unknownWebsite: "—",
      },
    },

    unread: "Unread",
    filters: {
      label: "Filter by status",
      all: "All",
      unanswered: "Unanswered",
      new: "New",
      awaiting: "Awaiting response",
      answered: "Answered",
      archived: "Archived",
    },
    search: {
      label: "Search inquiries",
      placeholder: "Search by name, email or subject",
      clear: "Clear search",
    },
    sort: {
      label: "Sort",
      activity: "Latest activity",
      activity_asc: "Oldest activity",
      desc: "Newest received",
      asc: "Oldest received",
    },
    columns: {
      status: "Status",
      customer: "Customer",
      subject: "Subject",
      website: "Website",
      lastActivity: "Last activity",
      received: "Received",
    },
    messageCount: (count: number) => `${count} messages in this conversation`,
    tableCaption:
      "Your inquiries, with their status, customer, subject, last activity and when they were received",
    unknownWebsite: "—",
    summary: (from: number, to: number, total: number) =>
      total === 1
        ? "Showing 1 inquiry"
        : `Showing ${from.toLocaleString("en-GB")}–${to.toLocaleString("en-GB")} of ${total.toLocaleString("en-GB")}`,
    pagination: {
      label: "Pagination",
      previous: "Previous",
      next: "Next",
      goToPage: (page: number) => `Go to page ${page}`,
      pageOf: (page: number, pageCount: number) => `Page ${page} of ${pageCount}`,
    },
    empty: {
      searchTitle: (query: string) => `No results for “${query}”`,
      searchDescription:
        "Nothing matches in the current view. Check the spelling or try a different name, email or subject.",
      clearSearch: "Clear search",
      filterTitle: "No inquiries here",
      filterDescription: (filter: string) => `You have no inquiries under “${filter}”.`,
      showAll: "Show all inquiries",
    },
  },

  // Plain-language reasons for a reply the email provider did not accept (PRD REP-8). The
  // provider's own error text is stored for support but never shown (Tech.md §9.1).
  sendErrors: {
    testing:
      "Flowdesk can't send to this address yet because email sending is still being set up. Contact your administrator.",
    sender: "The sender address isn't ready for sending yet. Contact your administrator, then retry.",
    recipient: "The customer's email address was rejected. Check that it's correct.",
    rateLimited: "Too many emails were sent at once. Wait a minute, then retry.",
    quota: "The email sending limit has been reached. Contact your administrator.",
    config: "Email sending isn't set up correctly. Contact your administrator.",
    unavailable: "The email provider couldn't be reached. Please retry.",
    rejected:
      "The email provider didn't accept this email. Retry, or contact your administrator if it keeps failing.",
    unconfirmed: "Flowdesk couldn't confirm this message was sent. It may have reached the customer.",
  },

  settings: {
    title: "Settings",
    description: "Manage your account and how your replies to customers are sent.",
    tabs: {
      label: "Settings sections",
      account: "Account",
      email: "Email",
    },
    email: {
      title: "Email",
      cardTitle: "Replies to customers",
      cardDescription: "How your replies look to customers, and when Flowdesk emails you.",
      senderName: "Sender name",
      senderNameHelp: "Customers see this name as the sender of your replies.",
      senderAddress: "Sender address",
      senderAddressHelp: "Managed by your Flowdesk administrator.",
      repliesNote: "When customers answer, their replies appear in Flowdesk.",
      signature: "Signature",
      signatureHelp: "Added below every reply. Leave empty to use the default shown here.",
      bcc: "BCC me on replies",
      bccHelp: (email: string) => `Send a copy of every reply to ${email}.`,
      notifications: "Notifications",
      notifyNewInquiry: "Email me about new inquiries",
      notifyCustomerReply: "Email me when a customer replies",
      notifyHelp: (email: string) => `Sent to ${email}.`,
      submit: "Save email settings",
      saved: "Email settings saved.",
      errors: {
        generic: "Something went wrong. Please try again.",
      },
    },
  },

  // The Automations page (PRD §5.13, Tech.md §18.2).
  automations: {
    title: "Automations",
    // AI replies (PRD AI-1 to AI-7, Tech.md §18.2).
    ai: {
      cardTitle: "AI replies",
      cardDescription:
        "Let AI answer new inquiries for you, using your business information, and follow up when the customer doesn't answer.",
      // PRD AI-3: names the required fields that are still empty.
      missingHint: (labels: readonly string[]) =>
        `To turn on AI replies, fill in ${new Intl.ListFormat("en-GB", { type: "conjunction" }).format(labels)}.`,
      // PRD AI-7.
      cancelNote: (count: number) =>
        `Turning this off cancels ${count} scheduled AI ${count === 1 ? "message" : "messages"}.`,
      delay: "Reply delay",
      delayHelp: "How long after an inquiry arrives the AI reply is sent, at any time of day.",
      delayOptions: {
        5: "5 min",
        15: "15 min",
        30: "30 min",
        60: "1 hour",
        120: "2 hours",
        240: "4 hours",
      } as Record<number, string>,
      followUps: "Follow-ups",
      followUpsHelp:
        "Short check-ins sent 48 hours after the previous message, until the customer replies.",
      followUpOptions: {
        0: "None",
        1: "1",
        2: "2",
      } as Record<number, string>,
      businessInfo: "Business information",
      businessInfoHelp:
        "The AI answers only from what you write here. Write it in any language; the AI replies in the customer's language.",
      optional: "optional",
      counter: (count: number, max: number) =>
        `${count.toLocaleString("en-GB")} / ${max.toLocaleString("en-GB")}`,
      fields: {
        about: {
          label: "About",
          help: "What your business does and who it is for.",
        },
        services: {
          label: "Services",
          help: "The services you offer.",
        },
        prices: {
          label: "Estimated prices",
          help: "The AI quotes only these prices, and always as estimates.",
        },
        workingHours: {
          label: "Working hours",
          help: "Information for the AI only. Replies are sent at any time of day.",
        },
        location: {
          label: "Location / service area",
          help: "Where you are, or the area you cover.",
        },
        contact: {
          label: "Contact phone / booking link",
          help: "How customers can reach you or book.",
        },
        faq: {
          label: "FAQ",
          help: "Questions customers often ask, with your answers.",
        },
        extraInstructions: {
          label: "Extra instructions",
          help: "Tone and style only, for example “write friendly and short replies”. They can't change what the AI is allowed to say.",
        },
      },
      submit: "Save AI settings",
      saved: "AI settings saved.",
      errors: {
        generic: "Something went wrong. Please try again.",
        fix: "Please fix the fields marked below.",
      },
      // "Try it" (PRD AI-6, Tech.md §18.2).
      preview: {
        title: "Try it",
        description:
          "See the reply the AI would write to a sample inquiry, using the information above, saved or not. Nothing is sent or saved.",
        subject: "Subject",
        message: "Message",
        // A ready-made example (PRD AI-6). The owner can change it.
        exampleSubject: "Quote request",
        exampleMessage:
          "Hi, I'd like to know roughly how much your service would cost and when you could fit me in. Thanks!",
        submit: "Try it",
        working: "Writing…",
        resultTitle: "The AI would reply:",
        skipped: (reason: string) => `The AI would not reply: ${reason}`,
        note: "When the AI sends a real reply, your signature and the note “This reply was prepared with the help of AI.” are added below it.",
        missingHint: (labels: readonly string[]) =>
          `To try it, fill in ${new Intl.ListFormat("en-GB", { type: "conjunction" }).format(labels)}.`,
        limit: "You've used all your previews for this hour. Please try again later.",
      },
    },
  },

  emails: {
    reply: {
      quoteHeader: (date: string, name: string) => `On ${date}, ${name} wrote:`,
      // Under the signature of every AI message; it cannot be turned off (PRD AI-21).
      aiNote: "This reply was prepared with the help of AI.",
    },
    newInquiry: {
      subject: (subject: string) => `New inquiry: ${subject}`,
      preview: (name: string) => `${name} sent you a message through your website.`,
      heading: "You have a new inquiry",
      from: "From",
      subjectLabel: "Subject",
      website: "Website",
      received: "Received",
      open: "Open in Flowdesk",
      footer: (business: string) =>
        `You're receiving this because new-inquiry notifications are turned on for ${business}.`,
    },
    customerReply: {
      subject: (name: string, subject: string) => `${name} replied: ${subject}`,
      preview: (name: string) => `${name} answered your email.`,
      heading: (name: string) => `${name} replied`,
      subjectLabel: "Inquiry",
      received: "Received",
      noText: "(No message text)",
      open: "Open in Flowdesk",
      footer: (business: string) =>
        `You're receiving this because customer-reply notifications are turned on for ${business}. You can turn them off in Settings → Email.`,
    },
    misdirectedReply: {
      subject: (name: string, subject: string) => `Not delivered to ${name}: ${subject}`,
      preview: (name: string) => `Your email didn't reach ${name}. Reply in Flowdesk instead.`,
      heading: (name: string) => `Your email didn't reach ${name}`,
      body: (name: string) =>
        `You answered from your own inbox, so your email went to Flowdesk instead of to ${name}. Flowdesk did not forward it, and ${name} has not received it.`,
      action: "Please open the conversation and send your reply from Flowdesk.",
      subjectLabel: "Inquiry",
      open: "Open in Flowdesk",
      footer: (business: string) =>
        `You're receiving this because someone at ${business} answered a copy of a Flowdesk reply from their own inbox.`,
    },
  },

  // Public landing page (PRD §5.14). Claims stay within PRD §5.1–5.8 and §5.13.
  landing: {
    meta: {
      title: "Flowdesk: Turn more inquiries into customers",
      description:
        "Flowdesk brings your website inquiries into one simple workspace. Reply by email, keep every conversation together, and let AI send the first reply when you're busy.",
    },
    contactEmail: "hello@flowdesk.app",
    nav: {
      label: "Main",
      product: "Product",
      features: "Features",
      pricing: "Pricing",
      faq: "FAQ",
      openMenu: "Open menu",
      menuTitle: "Menu",
      home: "Flowdesk home",
    },
    actions: {
      getStarted: "Get started",
      goToDashboard: "Go to dashboard",
      exploreProduct: "Explore the product",
    },
    hero: {
      title: "Turn more inquiries into customers.",
      lead: "Capture, manage and follow up with every potential customer, all from one simple workspace.",
      screenshotAlt:
        "The Flowdesk dashboard: inquiry counts, a chart of inquiries received this week, and the inquiries that need an answer.",
    },
    value: {
      // One h2: the first sentence in the foreground colour, the rest muted.
      titleLead: "Never lose another inquiry.",
      titleRest:
        "Every website form lands in one workspace, so you always know who is waiting for an answer and can follow up before they move on.",
      cards: {
        capture: {
          title: "Capture",
          body: "Bring website inquiries into one organized workspace.",
        },
        organize: {
          title: "Organize",
          body: "Keep track of every lead, conversation and opportunity.",
        },
        followUp: {
          title: "Follow up",
          body: "Make sure potential customers don't slip through the cracks.",
        },
      },
    },
    // The merged features section: a badge, a two-tone heading, then a scroll-highlighted list of
    // four features. Each panel's text is one sentence in the foreground colour, then the rest muted.
    features: {
      badge: "Features",
      titleLead: "One workspace for every inquiry.",
      titleRest:
        "Capture it, answer it by email and let AI follow up, so every potential customer hears back while they're still interested.",
      listLabel: "Features",
      items: {
        tracking: {
          label: "Track inquiries",
          lead: "Know exactly what still needs an answer.",
          rest: "Every form submission lands in one list with a clear status, so nothing waits unseen.",
          screenshotAlt:
            "The Flowdesk inquiry list: each inquiry's status, customer, subject, website and last activity, with unread ones highlighted.",
        },
        email: {
          label: "Reply by email",
          lead: "Reply from Flowdesk. Customers answer from their inbox.",
          rest: "Replies go out with your business name, and their answers land in the same conversation.",
          screenshotAlt:
            "A Flowdesk conversation: the customer's inquiry, the business's reply, the customer's answer by email and a second reply.",
        },
        aiReplies: {
          label: "AI replies",
          lead: "Let AI write the first reply.",
          rest: "Add your services, estimated prices and working hours, choose how soon it replies, and try it on a sample inquiry first.",
          screenshotAlt:
            "The Flowdesk Automations page: the AI replies switch, the reply delay, the number of follow-ups and the business information for the AI.",
        },
        followUps: {
          label: "Smart follow-ups",
          lead: "Follow-ups that know when to stop.",
          rest: "Up to two short check-ins, 48 hours apart, that stop the moment the customer replies.",
          screenshotAlt:
            "A Flowdesk conversation with a reply sent by AI, shown in violet, and the next AI follow-up scheduled with a Cancel button.",
        },
      },
    },
    // The dark AI section: what the AI will and won't do (PRD AI-15 to AI-19), then how it handles an
    // inquiry (PRD §5.13).
    ai: {
      kicker: "Flowdesk AI is",
      title: "Built to know its limits.",
      items: {
        facts: { title: "Sticks to the facts.", body: "Answers only from your business information." },
        prices: { title: "Estimates, never promises.", body: "Quotes only your estimated prices, clearly marked." },
        skips: { title: "Knows when to step back.", body: "Leaves spam, complaints and sensitive requests to you." },
        language: { title: "Speaks their language.", body: "Replies in your customer's language." },
      },
      flow: {
        badge: "AI replies",
        titleLead: "Every inquiry, handled the same careful way.",
        titleRest: "It reads, checks what you've told it, and only then replies.",
        stepsLabel: "How the AI handles an inquiry",
        steps: [
          { title: "Reads the inquiry", body: "Every new website inquiry, at any time of day." },
          {
            title: "Checks your business information",
            body: "Your services, estimated prices and working hours. Nothing else.",
          },
          {
            title: "Replies, or leaves it to you",
            body: "A reply after your chosen delay, or a skip for spam, complaints and sensitive requests.",
          },
        ],
        nodes: { inquiry: "New inquiry", info: "Your business info", reply: "Reply", leave: "Left to you" },
      },
    },
    pricing: {
      title: "Simple pricing.",
      lead: "One workspace for your inquiries. Add AI when you're ready.",
      popular: "Most popular",
      yearlyBadge: "2 months free",
      perMonth: "/ month",
      perYear: "/ year",
      plans: {
        starter: {
          name: "Starter",
          price: "$10",
          description: "Everything you need to manage inquiries.",
          features: [
            "Connect your website forms",
            "All inquiries in one place, with statuses",
            "Email replies and follow-ups from Flowdesk",
            "Customer replies in the same conversation",
            "Dashboard and email notifications",
            "Your business name and signature on every email",
          ],
        },
        pro: {
          name: "Pro",
          price: "$20",
          description: "Let AI handle first replies.",
          features: [
            "Everything in Starter",
            "AI first replies from your business information",
            "Up to two automatic AI follow-ups",
            "Try AI on a sample inquiry first",
            "Up to 100 AI messages a day",
          ],
        },
        proYearly: {
          name: "Pro yearly",
          price: "$200",
          description: "Everything in Pro, billed yearly.",
          features: ["Everything in Pro", "One payment a year"],
        },
      },
      footnote: "Prices in USD. Accounts are set up by our team; we'll connect your website for you.",
    },
    faq: {
      title: "Frequently asked questions",
      items: [
        {
          question: "Does Flowdesk work with my website?",
          answer:
            "Yes. Any website that can send a form can connect: WordPress, plain HTML, Webflow or custom code. You get a copy-paste HTML form and a JavaScript example with your form key already filled in.",
        },
        {
          question: "Do my customers need an account?",
          answer:
            "No. They fill in the form on your website, get your reply by email and answer from their own inbox.",
        },
        {
          question: "Do replies come from my business?",
          answer:
            "Yes. Every email carries your business name and signature, and your customers' answers come back into Flowdesk.",
        },
        {
          question: "Do I have to use AI?",
          answer:
            "No. AI replies are off until you turn them on, and turning them off cancels anything the AI had scheduled.",
        },
        {
          question: "Is my data shared?",
          answer:
            "Each business's data is kept separate. It's only shared with the email provider that delivers your replies and, only if you turn AI replies on, with the AI provider (Anthropic) that writes them.",
        },
        {
          question: "How do I get access?",
          answer:
            "We set up each account for you. Email hello@flowdesk.app and we'll connect your website and send your invitation.",
        },
      ],
    },
    footer: {
      tagline: "One simple workspace for every website inquiry.",
      productTitle: "Product",
      contactTitle: "Contact",
      emailLabel: "Email",
      links: { features: "Features", ai: "AI replies", pricing: "Pricing", faq: "FAQ" },
      copyright: "© 2026 Flowdesk",
    },
  },

  // Placeholder legal pages (PRD LAND-11), replaced with real texts before launch.
  legal: {
    lastUpdated: "Last updated 21 November 2026",
    comingSoon: "The full text is being prepared and will be published here before launch.",
    contact: "Questions in the meantime? Email",
    privacy: {
      title: "Privacy policy",
      description: "How Flowdesk handles your data.",
      intro:
        "Flowdesk keeps each business's data separate and uses visitor data only so the business can answer the inquiry.",
    },
    terms: {
      title: "Terms of service",
      description: "The terms for using Flowdesk.",
      intro: "These terms will describe how businesses can use Flowdesk and what we promise in return.",
    },
  },

  placeholder: {
    dashboardTitle: "Dashboard",
    dashboardBody: (name: string, business: string) => `Signed in as ${name} · ${business}`,
    adminTitle: "Admin",
    adminBody: "The admin area is coming soon.",
    nav: { dashboard: "Dashboard", account: "Account", admin: "Admin" },
  },
} as const;
