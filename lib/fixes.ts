import type { Category, Finding } from './search/types';

// "How to fix it" for every finding in the paid report: the opt-out / privacy page and the steps.
// This is what turns the report from "scary list" into something worth paying for (and not refunding).

/** email: the site takes opt-outs by email, so the report offers a ready-written request. */
export type Fix = { action: string; steps: string[]; url?: string; minutes: number; email?: string };

/** Opens the ready-written opt-out request in the visitor's own mail app. They send it, we never do. */
export function optOutMail(to: string, name: string, listingUrl?: string) {
  const body = [
    'Hello,',
    `Please remove my listing from your site and opt me out of the sale and sharing of my personal information.`,
    `Name: ${name}`,
    `Listing: ${listingUrl ?? '(paste the address of your listing here)'}`,
    'Please confirm by reply when it has been removed.',
    `Thank you,\n${name}`,
  ].join('\n\n');
  return `mailto:${to}?subject=${encodeURIComponent('Opt-out request: please remove my listing')}&body=${encodeURIComponent(body)}`;
}

// Opt-out pages and steps checked against the live sites / 2026 guides on 18 Dec 2026.
const BY_DOMAIN: Record<string, Fix> = {
  "spokeo.com": { action: "Opt out of Spokeo", url: "https://www.spokeo.com/optout", steps: ["Search your name on spokeo.com, open your listing and copy its web address (it ends in /p followed by numbers).", "Paste it at spokeo.com/optout with your email, pass the robot check and click OPT OUT.", "Click the link in Spokeo's confirmation email. Repeat for every listing that is you: Spokeo often has several per person."], minutes: 5 },
  "whitepages.com": { action: "Remove your Whitepages listing", url: "https://www.whitepages.com/suppression-requests", steps: ["Search yourself on whitepages.com and click your name (not the 'View Full Report' button), then copy the listing's web address.", "Paste it into the opt-out tool, click Remove Me and pick a reason.", "Enter a phone number, answer the automated call and type in the 4-digit code shown on screen. Don't want to give a number? Email privacyrequest@whitepages.com with your listing URL instead."], minutes: 5, email: "privacyrequest@whitepages.com" },
  "beenverified.com": { action: "Opt out of BeenVerified", url: "https://www.beenverified.com/app/optout/search", steps: ["Open the opt-out page and search your first name, last name and state.", "Fill in the identity form (name, age, street address, ZIP, email), choose your record and submit.", "Click 'VERIFY OPT-OUT' in the email BeenVerified sends. Repeat for each matching record."], minutes: 5 },
  "radaris.com": { action: "Remove your Radaris profile", url: "https://radaris.com/control-privacy", steps: ["Search yourself on radaris.com and copy your profile's web address.", "Paste it at radaris.com/control-privacy, click Start Removing and enter your email.", "Open the 'Radaris Information Removal' email and confirm. Repeat for each profile."], minutes: 10 },
  "peekyou.com": { action: "Clear the old PeekYou result from Google", url: "https://search.google.com/search-console/remove-outdated-content", steps: ["Nothing to submit: peekyou.com no longer publishes profiles. The domain now shows a notice that it is controlled by Atlas Data Privacy Corporation after a settled lawsuit.", "If an old PeekYou page still shows up when you Google yourself, ask Google to refresh it with the outdated-content tool."], minutes: 3 },
  "truepeoplesearch.com": { action: "Remove your TruePeopleSearch record", url: "https://www.truepeoplesearch.com/removal", steps: ["Enter your name and email at truepeoplesearch.com/removal, tick the boxes and click Send Request.", "Click the link in the email within 24 hours and fill in the longer form that opens.", "Keep the confirmation page. Repeat for any other record (e.g. an old address)."], minutes: 5 },
  "fastpeoplesearch.com": { action: "Remove your FastPeopleSearch record", url: "https://www.fastpeoplesearch.com/optout", steps: ["At fastpeoplesearch.com/optout choose 'The subject of this request', enter your name and email and submit.", "Click the link in the email within 24 hours.", "Fill in the full form (date of birth or street address, plus city, state, ZIP) so it matches your record, and submit."], minutes: 5 },
  "mylife.com": { action: "Remove your MyLife profile", url: "https://www.mylife.com/privacyrequest", steps: ["Search your name on mylife.com with the 'This is Me' switch on, open your profile and copy its web address (sit through the 'gathering info' animation).", "At mylife.com/privacyrequest fill in state, name, city and ZIP, verify your email with the code MyLife sends, and paste your profile URL.", "Submit and ignore any paid 'reputation' offers - the opt-out is free."], minutes: 10 },
  "thatsthem.com": { action: "Opt out of That's Them", url: "https://thatsthem.com/optout", steps: ["Fill in the form at thatsthem.com/optout (name, street address, city, state, ZIP, phone, email).", "Pass the robot check and click Submit; a green 'Request Submitted!' means it went through.", "Repeat for other addresses or phone numbers you appear under. Spokeo's opt-out does not cover this site."], minutes: 5 },
  "peopleconnect.us": { action: "Hide yourself on Intelius, TruthFinder, Instant Checkmate & US Search", url: "https://suppression.peopleconnect.us/login", steps: ["Enter your email at the Suppression Center and click the verification link within 15 minutes.", "Enter your date of birth (it can't be changed later) and legal name, pick your record, and verify with a code sent to a phone or email already on that record.", "On the next screen set 'Desired Behavior' to Suppressed and click Save - verifying alone does not hide you."], minutes: 10 },
  "intelius.com": { action: "Opt out of Intelius (PeopleConnect)", url: "https://suppression.peopleconnect.us/login", steps: ["Use the PeopleConnect Suppression Center - one request covers Intelius, TruthFinder, Instant Checkmate and US Search.", "Verify your email, date of birth and a contact detail on your record, then set your record to Suppressed and Save."], minutes: 10 },
  "truthfinder.com": { action: "Opt out of TruthFinder (PeopleConnect)", url: "https://suppression.peopleconnect.us/login", steps: ["Use the PeopleConnect Suppression Center - one request covers TruthFinder, Intelius, Instant Checkmate and US Search.", "Verify your email, date of birth and a contact detail on your record, then set your record to Suppressed and Save."], minutes: 10 },
  "instantcheckmate.com": { action: "Opt out of Instant Checkmate (PeopleConnect)", url: "https://suppression.peopleconnect.us/login", steps: ["Use the PeopleConnect Suppression Center - one request covers Instant Checkmate, TruthFinder, Intelius and US Search.", "Verify your email, date of birth and a contact detail on your record, then set your record to Suppressed and Save."], minutes: 10 },
  "ussearch.com": { action: "Opt out of US Search (PeopleConnect)", url: "https://suppression.peopleconnect.us/login", steps: ["Use the PeopleConnect Suppression Center - one request covers US Search, Intelius, TruthFinder and Instant Checkmate.", "Verify your email, date of birth and a contact detail on your record, then set your record to Suppressed and Save."], minutes: 10 },
  "zabasearch.com": { action: "Opt out of ZabaSearch (via PeopleConnect)", url: "https://suppression.peopleconnect.us/login", steps: ["Run the PeopleConnect Suppression Center request (ZabaSearch's own /optout page no longer exists).", "If ZabaSearch still shows you a few days later, email privacy@intelius.com with the page address and ask for removal."], minutes: 10 },
  "peoplefinders.com": { action: "Opt out of PeopleFinders", url: "https://www.peoplefinders.com/opt-out", steps: ["Open peoplefinders.com/opt-out and start the free request (paste your profile URL or enter your name and email, then pass the robot check).", "Click the link in the email from support@peoplefinders.com within 24 hours and complete the Record Suppression Form.", "If it is refused, call (877) 551-9688 or use a state privacy-law request (California residents: see the DROP entry)."], minutes: 10 },
  "nuwber.com": { action: "Remove your Nuwber listing", url: "https://nuwber.com/removal/link", steps: ["Search yourself on nuwber.com, open your listing and copy its web address.", "Paste it at nuwber.com/removal/link, click Opt Out, confirm it's you and enter your email.", "Click 'Confirm request' in Nuwber's email. If the site won't load at all, it may be offline - use Google's outdated-content tool for any leftover results."], minutes: 5 }, // not verified Dec 2026 — site may be down
  "usphonebook.com": { action: "Remove your USPhoneBook record", url: "https://www.usphonebook.com/removal", steps: ["Enter your name and email at usphonebook.com/removal and click Begin Removal Process.", "Open the email (check spam) and click the link within 24 hours.", "Fill in the full form (name, birth date, phone, street address, ZIP) and submit."], minutes: 5 },
  "cyberbackgroundchecks.com": { action: "Remove your CyberBackgroundChecks record", url: "https://www.cyberbackgroundchecks.com/removal", steps: ["Enter your name and email at cyberbackgroundchecks.com/removal and click Send Request.", "Click the link in the email within 24 hours.", "Fill in the Record Suppression Form (leave out periods and hyphens in names, e.g. 'Brown Jr') and submit."], minutes: 5 },
  "clustrmaps.com": { action: "Clear the old ClustrMaps result from Google", url: "https://search.google.com/search-console/remove-outdated-content", steps: ["Nothing to submit: the site has been offline since mid-2026.", "If old ClustrMaps pages still appear when you Google yourself, ask Google to refresh them with the outdated-content tool.", "Check again occasionally - the domain is still registered and could come back."], minutes: 3 },
  "searchpeoplefree.com": { action: "Remove your SearchPeopleFree record", url: "https://www.searchpeoplefree.com/opt-out", steps: ["Enter your name and email at searchpeoplefree.com/opt-out, tick the consent box and submit.", "Click 'Click here to fill out the form' in the email within 24 hours - you then have 30 minutes to finish.", "Fill in the detailed form (phone, birth date, street address, city, state) and submit."], minutes: 5 },
  "facebook.com": { action: "Lock down your Facebook profile", url: "https://www.facebook.com/privacy/checkup/", steps: ["Open Privacy Checkup (Settings & privacy > Privacy Checkup) and review 'Who can see what you share' - hide phone, email, birthday and set future posts to Friends.", "In 'How people can find you', limit who can look you up by phone number or email and who can send friend requests.", "To delete instead: Settings > Accounts Center (or Meta Account) > Personal details > Account ownership and control > Deactivation or deletion. Guide: https://www.facebook.com/help/224562897555674"], minutes: 5 },
  "instagram.com": { action: "Make your Instagram private", url: "https://help.instagram.com/448523408565555", steps: ["In Instagram go to More > Settings > Account Privacy and switch on Private account, then confirm 'Switch to private'.", "Business accounts can't be private - switch back to a personal account first.", "To delete instead: Settings > Accounts Center > Personal details > Account ownership and control > Deactivation or deletion. Guide: https://help.instagram.com/139886812848894"], minutes: 1 },
  "linkedin.com": { action: "Limit what strangers see on LinkedIn", url: "https://www.linkedin.com/public-profile/settings", steps: ["Open your public profile settings (Me > your profile > the edit icon next to 'Public profile & URL').", "Switch 'Your profile's public visibility' to Off, or turn off the sections you don't want shown to people who aren't signed in and to Google.", "To close the account instead: https://www.linkedin.com/help/linkedin/answer/a1379064"], minutes: 3 },
  "tiktok.com": { action: "Make your TikTok private", url: "https://support.tiktok.com/en/account-and-privacy/account-privacy-settings/making-your-account-public-or-private", steps: ["In the app tap Profile > Menu > Settings and privacy > Privacy and turn on Private account.", "Your name, username and profile photo stay visible and searchable even when private.", "To delete instead: Settings and privacy > Account > Deactivate or delete account. Guide: https://support.tiktok.com/en/account-and-privacy/deleting-an-account/deleting-an-account"], minutes: 1 },
  "x.com": { action: "Protect your posts on X", url: "https://help.x.com/en/safety-and-security/how-to-make-x-private-and-public", steps: ["Go to Settings and privacy > Privacy and safety > Audience and tagging and turn on 'Protect your posts'.", "To leave instead: Settings and privacy > Your account > Deactivate your account. Guide: https://help.x.com/en/managing-your-account/how-to-deactivate-x-account"], minutes: 2 },
  'twitter.com': { action: "Protect your posts on X", url: "https://help.x.com/en/safety-and-security/how-to-make-x-private-and-public", steps: ["Go to Settings and privacy > Privacy and safety > Audience and tagging and turn on 'Protect your posts'.", "To leave instead: Settings and privacy > Your account > Deactivate your account. Guide: https://help.x.com/en/managing-your-account/how-to-deactivate-x-account"], minutes: 2 },
  "reddit.com": { action: "Delete or clean up your Reddit account", url: "https://support.reddithelp.com/hc/en-us/articles/204579509-How-do-I-delete-my-account", steps: ["First delete any posts and comments you want gone - after account deletion they stay up, just without your username.", "Go to reddit.com/settings/account > Delete Account, tick the box and confirm (app: avatar > menu > Settings > Delete account).", "If you signed up with Google, Apple or a phone number you may be asked to set a password or enter a code first."], minutes: 10 },
  "venmo.com": { action: "Make your Venmo payments private", url: "https://help.venmo.com/cs/articles/changing-payment-privacy-hiding-past-payments-vhel191", steps: ["In the app: Me tab > Settings (gear) > Privacy > choose Private for future payments.", "In the same Privacy menu, use the past-transactions option to make your whole history private.", "Venmo always uses the stricter setting of the two people in a payment."], minutes: 2 },
  "strava.com": { action: "Hide your runs and home on Strava", url: "https://support.strava.com/en-us/articles/15401951-privacy-controls", steps: ["Open Privacy Controls (strava.com/settings/privacy, or Settings > Privacy Controls in the app).", "Set Profile page to Followers and Activities to Followers or Only You.", "Use Map Visibility to hide the start and end of activities (e.g. near home) or the whole map."], minutes: 3 },
  "youtube.com": { action: "Hide or delete old YouTube videos", url: "https://support.google.com/youtube/answer/55759", steps: ["Hide your channel (reversible): YouTube > Settings > Advanced settings > Hide your channel.", "Or set single videos to Private or Unlisted in YouTube Studio > Content > Visibility: https://support.google.com/youtube/answer/157177", "To delete permanently (computer only): YouTube Studio > Settings > Channel > Advanced settings > Remove YouTube Content: https://support.google.com/youtube/answer/18261435"], minutes: 5 },
  "pinterest.com": { action: "Close or hide your Pinterest account", url: "https://help.pinterest.com/en/article/deactivate-or-close-your-account", steps: ["Settings > Account management > Delete account (app: profile > Account management > Delete your data and account).", "Confirm through the email Pinterest sends.", "Or choose Deactivate to hide your profile and boards temporarily."], minutes: 3 },
  "github.com": { action: "Clean up your GitHub profile", url: "https://docs.github.com/en/account-and-profile/how-tos/account-management/deleting-your-personal-account", steps: ["Back up anything you want to keep, then Settings > Account > Delete your account and confirm.", "Keeping the account? Settings > Emails > tick 'Keep my email addresses private' and 'Block command line pushes that expose my email' (older commits keep the old address): https://docs.github.com/en/account-and-profile/how-tos/email-preferences/setting-your-commit-email-address"], minutes: 5 },
  "medium.com": { action: "Delete or deactivate your Medium account", url: "https://help.medium.com/hc/en-us/articles/115004914748-Delete-your-account", steps: ["Go to medium.com/me/settings (Account tab) and click Delete account at the bottom.", "Type 'delete' and confirm.", "Cancel any App Store or Google Play subscription first; or choose Deactivate to hide everything without losing it."], minutes: 3 },
  "flickr.com": { action: "Delete your Flickr account", url: "https://www.flickrhelp.com/hc/en-us/articles/4404071373588-Delete-your-Flickr-account", steps: ["Profile photo > Settings > 'Accounts & Subscription' tab > Delete your Flickr account.", "Click OK-NEXT, enter your password, tick 'Yes, I fully understand' and click DELETE MY ACCOUNT.", "Public photos can linger in Google for a while - use Google's outdated-content tool if needed."], minutes: 3 },
  "soundcloud.com": { action: "Delete your SoundCloud account", url: "https://help.soundcloud.com/hc/en-us/articles/115003563188-How-can-I-delete-my-account", steps: ["On the web go to soundcloud.com/settings and click 'delete account' at the bottom.", "In the app: avatar on the Library screen > Settings > Account > Delete account > confirm.", "Old profile links can stay in Google for a while; use Google's outdated-content tool if they linger."], minutes: 3 },
  "gravatar.com": { action: "Disable your Gravatar profile", url: "https://support.gravatar.com/managing-account-settings/close-account/", steps: ["Delete just Gravatar: log in at gravatar.com > Account Settings > Security & data > Disable > Disable Account.", "Or close your whole WordPress.com account, which also deletes your Gravatar data."], minutes: 3 },
  "myspace.com": { action: "Delete your old Myspace profile", url: "https://help.myspace.com/hc/en-us/articles/202241380-Delete-your-Profile", steps: ["On a computer (not phone) go to myspace.com/settings/profile (Gear icon > Account).", "Click Delete account, pick a reason and click Delete my account.", "Lost the old email or password? Use Myspace's help articles and request form linked on that page."], minutes: 5 },
  "web.archive.org": { action: "Ask the Internet Archive to remove the page", url: "https://help.archive.org/help/how-do-i-request-to-remove-something-from-archive-org/", steps: ["Email info@archive.org.", "List the exact URL(s), the time period you want excluded, and when you controlled the site or account.", "Explain why; the Archive's team reviews each request."], minutes: 10 },
};

const GOOGLE_RESULTS_ABOUT_YOU = 'https://myactivity.google.com/results-about-you';
const GOOGLE_OUTDATED = 'https://search.google.com/search-console/remove-outdated-content';

const BY_CATEGORY: Record<Category, Fix> = {
  broker: {
    action: 'Opt out of this people-search site',
    url: GOOGLE_RESULTS_ABOUT_YOU,
    steps: ['Find the site\'s "opt out" or "remove my information" page (usually linked in the footer).', 'Submit your listing\'s URL and confirm by email.', 'Ask Google to drop results that show your contact details with "Results about you".'],
    minutes: 10,
  },
  old_account: {
    action: 'Delete or lock the old account',
    steps: ['Sign in (use "forgot password" with your old email).', 'Delete the account, or set it to private.', 'If the page is gone but still shows in Google, use Google\'s outdated-content tool.'],
    url: GOOGLE_OUTDATED,
    minutes: 10,
  },
  photo: {
    action: 'Remove or hide the photo',
    steps: ['Delete it or make it private where it was posted (or ask the page owner).', 'Then ask Google to refresh it with the outdated-content tool.'],
    url: GOOGLE_OUTDATED,
    minutes: 5,
  },
  mention: {
    action: 'Ask the site to update or remove it',
    steps: ['Contact the site owner and ask them to remove your name.', 'If it shows your phone, address or email, ask Google to remove it with "Results about you".'],
    url: GOOGLE_RESULTS_ABOUT_YOU,
    minutes: 10,
  },
  social: {
    action: 'Make the profile private',
    steps: ['Open the profile\'s privacy settings.', 'Hide it from search engines and set it to private / friends only.'],
    minutes: 3,
  },
};

const BREACH: Fix = {
  action: 'Secure the account this breach exposed',
  steps: ['Change the password on that site, and everywhere else you used the same one.', 'Turn on two-step verification for your email account first: it can reset all the others.', 'Don’t use the account any more? Sign in and delete it, so the next breach has nothing of yours.'],
  minutes: 5,
};
const BREACH_NO_PASSWORD: Fix = {
  action: 'Limit what this breach can be used for',
  steps: ['Expect more convincing spam and scam messages to this address. Never sign in through a link in one.', 'Turn on two-step verification for your email account.', 'Don’t use the account any more? Sign in and delete it.'],
  minutes: 5,
};

export function fixFor(f: Pick<Finding, 'category' | 'sourceDomain' | 'signal'>): Fix {
  if (f.signal === 'password_breach') return BREACH;
  if (f.signal === 'breach') return BREACH_NO_PASSWORD;
  return BY_DOMAIN[f.sourceDomain] ?? BY_CATEGORY[f.category];
}
