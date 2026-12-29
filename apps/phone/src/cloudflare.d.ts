/** What the Agents SDK's own methods answer with on Cloudflare. The app reads the workspace's calls from the server's
 *  class, and one inherited answer without a name turns the type of every call into `any`. */
interface EmailSendResult { readonly messageId: string }

interface InstanceStatus { readonly status: string }
