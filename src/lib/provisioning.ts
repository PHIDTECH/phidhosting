/**
 * Provisioning engine — turns paid orders into real services.
 *
 * Flow:
 *   Payment received → provisionOrder(orderId)
 *     → creates HostingAccount / EmailService records + ProvisioningJobs
 *     → processProvisioningJob executes each job against WHM / Mailcow
 *
 * Job types: HOSTING_CREATE, HOSTING_SUSPEND, HOSTING_UNSUSPEND,
 *            HOSTING_TERMINATE, EMAIL_CREATE, EMAIL_SUSPEND, DOMAIN_REGISTER
 */
import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import {
  createWhmAccount,
  suspendWhmAccount,
  unsuspendWhmAccount,
  terminateWhmAccount,
  changeWhmPackage,
  selectProvisioningServer,
  logWhmCall,
} from "@/lib/whm";
import {
  addMailcowDomain,
  createMailbox,
  setMailboxActive,
} from "@/lib/mailcow";
import {
  saveContact,
  registerDomain,
  getAsyncOperation,
} from "@/lib/spaceship";
import { isTzDomain, registerTzDomain } from "@/lib/rodline";

function generateUsername(domain: string): string {
  const base = domain.split(".")[0].replace(/[^a-z0-9]/gi, "").toLowerCase().slice(0, 8) || "user";
  const suffix = crypto.randomBytes(2).toString("hex");
  return `ph${base}${suffix}`.slice(0, 16);
}

function generatePassword(): string {
  return crypto.randomBytes(9).toString("base64url") + "A1!";
}

function addPeriod(date: Date, billingPeriod: string | null): Date {
  const d = new Date(date);
  if (billingPeriod === "MONTHLY") d.setMonth(d.getMonth() + 1);
  else if (billingPeriod === "BIENNIALLY") d.setFullYear(d.getFullYear() + 2);
  else d.setFullYear(d.getFullYear() + 1); // ANNUALLY and default
  return d;
}

async function log(jobId: string, level: "info" | "warn" | "error", message: string, data?: unknown) {
  await prisma.provisioningLog.create({
    data: { jobId, level, message, data: data === undefined ? undefined : JSON.stringify(data) },
  });
}

/**
 * Create service records + provisioning jobs for every item on a paid order,
 * then process each job immediately (async-safe — call fire-and-forget).
 */
export async function provisionOrder(orderId: string) {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: { items: true, user: { select: { id: true, email: true } } },
  });
  if (!order) {
    console.error(`[Provisioning] Order ${orderId} not found`);
    return;
  }

  const alreadyProcessed = await prisma.provisioningJob.count({ where: { orderId } });
  if (alreadyProcessed > 0) return; // idempotent — don't provision twice

  for (const item of order.items) {
    let jobId: string | null = null;

    if (item.type === "HOSTING" && item.hostingPackageId && item.domain) {
      // Resolve the best server for this package
      const serverId = await selectProvisioningServer(item.hostingPackageId);
      const account = await prisma.hostingAccount.create({
        data: {
          userId: order.userId,
          packageId: item.hostingPackageId,
          domain: item.domain,
          status: "PROVISIONING",
          billingPeriod: item.billingPeriod ?? "ANNUALLY",
          serverId: serverId ?? undefined,
        },
      });
      const job = await prisma.provisioningJob.create({
        data: {
          type: "HOSTING_CREATE",
          orderId,
          hostingAccountId: account.id,
          payload: JSON.stringify({ contactEmail: order.user.email }),
        },
      });
      jobId = job.id;
    } else if (item.type === "EMAIL" && item.emailPackageId && item.domain) {
      const service = await prisma.emailService.create({
        data: {
          userId: order.userId,
          packageId: item.emailPackageId,
          domain: item.domain,
          status: "PROVISIONING",
          billingPeriod: item.billingPeriod ?? "ANNUALLY",
        },
      });
      const job = await prisma.provisioningJob.create({
        data: {
          type: "EMAIL_CREATE",
          orderId,
          emailServiceId: service.id,
          payload: JSON.stringify({}),
        },
      });
      jobId = job.id;
    } else if (item.type === "DOMAIN" && item.domain) {
      const job = await prisma.provisioningJob.create({
        data: {
          type: "DOMAIN_REGISTER",
          orderId,
          payload: JSON.stringify({ domain: item.domain, extensionId: item.domainExtensionId }),
        },
      });
      jobId = job.id;
    }

    if (jobId) await processProvisioningJob(jobId);
  }
}

/**
 * Execute a single provisioning job against the relevant provider.
 * Safe to re-run: FAILED → PENDING → call again.
 */
export async function processProvisioningJob(jobId: string) {
  const job = await prisma.provisioningJob.findUnique({
    where: { id: jobId },
    include: {
      hostingAccount: { include: { package: true, user: { select: { email: true } } } },
      emailService: { include: { package: true, user: { select: { email: true, name: true } } } },
    },
  });
  if (!job) return;

  await prisma.provisioningJob.update({
    where: { id: jobId },
    data: { status: "PROCESSING", attempts: { increment: 1 }, lastAttemptAt: new Date() },
  });
  await log(jobId, "info", `Processing ${job.type} (attempt ${job.attempts + 1})`);

  const fail = async (message: string) => {
    await prisma.provisioningJob.update({
      where: { id: jobId },
      data: { status: "FAILED", failedAt: new Date(), errorMessage: message },
    });
    await log(jobId, "error", message);
  };
  const done = async (message: string, result?: unknown) => {
    await prisma.provisioningJob.update({
      where: { id: jobId },
      data: {
        status: "COMPLETED",
        completedAt: new Date(),
        result: result === undefined ? undefined : JSON.stringify(result),
      },
    });
    await log(jobId, "info", message, result);
  };

  try {
    switch (job.type) {
      case "HOSTING_CREATE": {
        const account = job.hostingAccount;
        if (!account) return fail("Hosting account record missing");

        // Prevent duplicate provisioning — if username already set the account was provisioned
        if (account.username && account.status === "ACTIVE") {
          return done(`Already provisioned: ${account.username} for ${account.domain}`);
        }

        // Resolve serverId: prefer account.serverId, then fall back to package assignment
        const serverId = account.serverId ?? await selectProvisioningServer(account.packageId);

        const username = generateUsername(account.domain);
        const password = generatePassword();
        const start = Date.now();
        const result = await createWhmAccount({
          domain: account.domain,
          username,
          password,
          contactEmail: account.user.email,
          packageName: account.package.cPanelPackageName ?? undefined,
          quotaMB: account.package.storageGB * 1024,
          bandwidthMB: (account.package.bandwidthGB ?? 0) * 1024,
          serverId: serverId ?? undefined,
        });

        // Log the WHM call
        if (serverId) {
          await logWhmCall({
            serverId,
            operation: "createacct",
            success: result.success,
            durationMs: Date.now() - start,
            error: result.error,
            orderId: job.orderId ?? undefined,
            userId: account.user.email,
          });
        }

        if (!result.success) return fail(result.error ?? "WHM createacct failed");

        const now = new Date();
        await prisma.hostingAccount.update({
          where: { id: account.id },
          data: {
            username,
            status: "ACTIVE",
            serverId: serverId ?? undefined,
            startDate: now,
            expiryDate: addPeriod(now, account.billingPeriod),
            notes: result.sandbox
              ? `cPanel password (sandbox): ${password}`
              : `Provisioned via WHM. Password set during creation.`,
          },
        });

        // Create a Subscription record so renewal engine can track this
        const existingSub = await prisma.subscription.findUnique({ where: { hostingAccountId: account.id } });
        if (!existingSub) {
          await prisma.subscription.create({
            data: {
              userId: account.userId,
              type: "WEB_HOSTING",
              status: "ACTIVE",
              billingPeriod: account.billingPeriod,
              startDate: now,
              nextDueDate: addPeriod(now, account.billingPeriod),
              autoRenew: true,
              hostingAccountId: account.id,
            },
          });
        }

        // In-app notification for customer
        await prisma.notification.create({
          data: {
            userId: account.userId,
            type: "HOSTING",
            title: "Hosting account activated",
            message: `Your hosting for ${account.domain} is now live. ${result.sandbox ? "(Sandbox mode)" : "Log in to cPanel to get started."}`,
            link: "/dashboard/hosting",
          },
        });

        return done(`WHM account ${username} created for ${account.domain}`, result);
      }

      case "HOSTING_SUSPEND":
      case "HOSTING_UNSUSPEND":
      case "HOSTING_TERMINATE": {
        const account = job.hostingAccount;
        if (!account?.username) return fail("Hosting account or username missing");

        const serverId = account.serverId ?? undefined;
        const payload = JSON.parse(job.payload ?? "{}") as { reason?: string };
        const start = Date.now();

        const fn = job.type === "HOSTING_SUSPEND"
          ? () => suspendWhmAccount(account.username!, payload.reason ?? "Account suspended by PHIDHOSTING", serverId)
          : job.type === "HOSTING_UNSUSPEND"
            ? () => unsuspendWhmAccount(account.username!, serverId)
            : () => terminateWhmAccount(account.username!, serverId);

        const result = await fn();

        if (serverId) {
          await logWhmCall({
            serverId,
            operation: job.type === "HOSTING_SUSPEND" ? "suspendacct" : job.type === "HOSTING_UNSUSPEND" ? "unsuspendacct" : "removeacct",
            success: result.success,
            durationMs: Date.now() - start,
            error: result.error,
            userId: account.userId,
          });
        }

        if (!result.success) return fail(result.error ?? "WHM call failed");

        await prisma.hostingAccount.update({
          where: { id: account.id },
          data: job.type === "HOSTING_TERMINATE"
            ? { status: "TERMINATED" }
            : job.type === "HOSTING_SUSPEND"
              ? { status: "SUSPENDED", suspendedAt: new Date(), suspendReason: payload.reason ?? null }
              : { status: "ACTIVE", suspendedAt: null, suspendReason: null },
        });

        // Notify customer
        if (job.type === "HOSTING_SUSPEND") {
          await prisma.notification.create({
            data: {
              userId: account.userId,
              type: "WARNING",
              title: `Hosting suspended: ${account.domain}`,
              message: payload.reason ?? "Your hosting account has been suspended. Please settle any outstanding invoices.",
              link: "/dashboard/invoices",
            },
          });
        } else if (job.type === "HOSTING_UNSUSPEND") {
          await prisma.notification.create({
            data: {
              userId: account.userId,
              type: "HOSTING",
              title: `Hosting reactivated: ${account.domain}`,
              message: "Your hosting account has been reactivated. Your website is live again.",
              link: "/dashboard/hosting",
            },
          });
        }

        return done(`${job.type} completed for ${account.username}`, result);
      }

      case "HOSTING_CHANGE_PACKAGE": {
        const account = job.hostingAccount;
        if (!account?.username) return fail("Hosting account or username missing");
        const payload = JSON.parse(job.payload ?? "{}") as { newPackageId?: string; whmPackageName?: string };
        if (!payload.whmPackageName) return fail("No whmPackageName in payload");

        const serverId = account.serverId ?? undefined;
        const start = Date.now();
        const result = await changeWhmPackage(account.username, payload.whmPackageName, serverId);

        if (serverId) {
          await logWhmCall({
            serverId,
            operation: "changepackage",
            success: result.success,
            durationMs: Date.now() - start,
            error: result.error,
            userId: account.userId,
          });
        }

        if (!result.success) return fail(result.error ?? "WHM changepackage failed");

        // Update the hosting account's package reference
        if (payload.newPackageId) {
          await prisma.hostingAccount.update({
            where: { id: account.id },
            data: { packageId: payload.newPackageId },
          });
        }
        return done(`Package changed to ${payload.whmPackageName} for ${account.username}`, result);
      }

      case "EMAIL_CREATE": {
        const service = job.emailService;
        if (!service) return fail("Email service record missing");

        const domainResult = await addMailcowDomain(service.domain, `PHIDHOSTING service ${service.id}`);
        if (!domainResult.success) return fail(domainResult.error ?? "Mailcow add domain failed");

        const password = generatePassword();
        const mboxResult = await createMailbox({
          localPart: "info",
          domain: service.domain,
          displayName: service.user.name ?? service.domain,
          password,
          quotaMB: Math.round(service.package.mailboxQuotaGB * 1024),
        });
        if (!mboxResult.success) return fail(mboxResult.error ?? "Mailcow add mailbox failed");

        const mailbox = await prisma.mailbox.create({
          data: {
            emailServiceId: service.id,
            localPart: "info",
            domain: service.domain,
            fullEmail: `info@${service.domain}`,
            quotaGB: service.package.mailboxQuotaGB,
            status: "active",
          },
        });

        const now = new Date();
        await prisma.emailService.update({
          where: { id: service.id },
          data: {
            status: "ACTIVE",
            startDate: now,
            expiryDate: addPeriod(now, service.billingPeriod),
            notes: domainResult.sandbox
              ? `info@${service.domain} password (sandbox): ${password}`
              : `Default mailbox info@${service.domain} created.`,
          },
        });
        return done(`Mailcow domain ${service.domain} + mailbox ${mailbox.fullEmail} created`);
      }

      case "EMAIL_SUSPEND": {
        const service = job.emailService;
        if (!service) return fail("Email service record missing");
        const mailboxes = await prisma.mailbox.findMany({
          where: { emailServiceId: service.id },
          select: { fullEmail: true },
        });
        for (const m of mailboxes) {
          const r = await setMailboxActive(m.fullEmail, false);
          if (!r.success) return fail(r.error ?? "Mailcow suspend failed");
        }
        await prisma.emailService.update({
          where: { id: service.id },
          data: { status: "SUSPENDED", suspendedAt: new Date() },
        });
        return done(`Suspended ${mailboxes.length} mailbox(es) on ${service.domain}`);
      }

      case "DOMAIN_REGISTER": {
        const payload = JSON.parse(job.payload ?? "{}") as { domain?: string; extensionId?: string };
        if (!payload.domain) return fail("No domain in job payload");

        const order = await prisma.order.findUnique({
          where: { id: job.orderId ?? "" },
          include: { user: { include: { profile: true } } },
        });
        if (!order) return fail("Order not found for domain registration");

        const user = order.user;
        const profile = user.profile;

        // Spaceship requires full registrant contact details.
        if (!profile?.address1 || !profile.city || !profile.postalCode || !user.phone) {
          await log(jobId, "warn", `Customer profile incomplete for ${payload.domain} — needs address/city/postal/phone`);
          return done(`Domain ${payload.domain} queued — customer contact profile incomplete, manual registration required`);
        }

        const [firstName, ...rest] = (user.name ?? "Customer").trim().split(/\s+/);
        const digits = user.phone.replace(/\D/g, "");
        const local = digits.startsWith("255") ? digits : digits.startsWith("0") ? "255" + digits.slice(1) : digits;
        const phone = `+${local.slice(0, 3)}.${local.slice(3)}`;

        const tld = "." + payload.domain.split(".").slice(1).join(".");
        const now = new Date();
        const expiry = new Date(now);
        expiry.setFullYear(expiry.getFullYear() + 1);

        // ── RodLine path for .tz domains ──────────────────────────────────
        if (isTzDomain(payload.domain)) {
          const rodlineContact = profile?.address1 ? {
            firstname: firstName,
            lastname: rest.join(" ") || "Customer",
            companyname: profile.companyName ?? undefined,
            email: user.email,
            address1: profile.address1,
            city: profile.city,
            country: profile.country || "TZ",
            state: profile.state ?? undefined,
            postcode: profile.postalCode ?? undefined,
            phonenumber: phone,
          } : undefined;

          const reg = await registerTzDomain(payload.domain, {
            years: 1,
            contact: rodlineContact,
            idempotencyKey: `order-${job.orderId}-${payload.domain}`,
          });
          if (!reg.success) return fail(reg.error ?? "RodLine registration failed");

          const rodlineRegistrar = await prisma.registrar.findUnique({
            where: { slug: "rodline" }, select: { id: true },
          });
          const domainStatus = reg.registrationStatus === "registered" ? "ACTIVE" : "PENDING";

          await prisma.domain.upsert({
            where: { domainName: payload.domain },
            update: { status: domainStatus, registrarId: rodlineRegistrar?.id,
              notes: `RodLine order ${reg.orderId ?? "n/a"} (${reg.registrationStatus})` },
            create: {
              userId: order.userId,
              domainName: payload.domain,
              tld,
              extensionId: payload.extensionId ?? undefined,
              registrarId: rodlineRegistrar?.id,
              status: domainStatus,
              registrationDate: now,
              expiryDate: expiry,
              autoRenew: false,
              privacyProtection: false,
              registrantEmail: user.email,
              registrantName: user.name,
              notes: `Registered via RodLine (order ${reg.orderId ?? "n/a"}, ${reg.registrationStatus})`,
            },
          });

          if (domainStatus === "PENDING") {
            return done(`Domain ${payload.domain} registration submitted via RodLine — pending registry confirmation`);
          }
          return done(`Domain ${payload.domain} registered via RodLine`);
        }

        // ── Spaceship path for all other TLDs ────────────────────────────
        const contact = await saveContact({
          firstName,
          lastName: rest.join(" ") || "Customer",
          organization: profile.companyName ?? undefined,
          email: user.email,
          address1: profile.address1,
          city: profile.city,
          country: profile.country || "TZ",
          stateProvince: profile.state ?? undefined,
          postalCode: profile.postalCode,
          phone,
        });
        if (!contact.success || !contact.contactId) {
          return fail(contact.error ?? "Spaceship contact save failed");
        }

        const reg = await registerDomain(payload.domain, {
          years: 1,
          contactId: contact.contactId,
          autoRenew: true,
        });
        if (!reg.success) return fail(reg.error ?? "Spaceship registration request failed");

        // Registration is async — poll the operation briefly.
        let status = "pending";
        for (let i = 0; i < 6 && status === "pending" && reg.operationId; i++) {
          await new Promise((r) => setTimeout(r, 8000));
          const op = await getAsyncOperation(reg.operationId);
          if (op.success) status = op.status ?? "pending";
          else break;
        }
        if (status === "failed") {
          return fail(`Spaceship registration operation failed (op ${reg.operationId})`);
        }

        const registrar = await prisma.registrar.findUnique({
          where: { slug: "spaceship" },
          select: { id: true },
        });
        const domainStatus = status === "success" ? "ACTIVE" : "PENDING";

        await prisma.domain.upsert({
          where: { domainName: payload.domain },
          update: {
            status: domainStatus,
            registrarId: registrar?.id,
            notes: `Spaceship registration op ${reg.operationId ?? "n/a"} (${status})`,
          },
          create: {
            userId: order.userId,
            domainName: payload.domain,
            tld,
            extensionId: payload.extensionId ?? undefined,
            registrarId: registrar?.id,
            status: domainStatus,
            registrationDate: now,
            expiryDate: expiry,
            autoRenew: true,
            privacyProtection: true,
            registrantEmail: user.email,
            registrantName: user.name,
            notes: `Registered via Spaceship (operation ${reg.operationId ?? "n/a"}, status ${status})`,
          },
        });

        if (status === "pending") {
          return done(`Domain ${payload.domain} registration submitted — Spaceship op ${reg.operationId} still processing`);
        }
        return done(`Domain ${payload.domain} registered via Spaceship`);
      }

      // ── DOMAIN_RENEW ──────────────────────────────────────────────────────
      case "DOMAIN_RENEW": {
        const payload = JSON.parse(job.payload ?? "{}") as { domainId?: string; years?: number };
        if (!payload.domainId) return fail("No domainId in renewal payload");

        const domain = await prisma.domain.findUnique({ where: { id: payload.domainId } });
        if (!domain) return fail("Domain record not found");

        const years = payload.years ?? 1;
        const currentExpiry = domain.expiryDate ? new Date(domain.expiryDate) : new Date();
        const newExpiry = new Date(currentExpiry);
        newExpiry.setFullYear(newExpiry.getFullYear() + years);

        // Update expiry in DB — actual registrar renewal is handled out-of-band
        // (Spaceship/RodLine renewal API calls would go here when implemented)
        await prisma.domain.update({
          where: { id: domain.id },
          data: {
            expiryDate: newExpiry,
            status: "ACTIVE",
            notes: `Renewed ${years}yr(s) — job ${jobId}`,
          },
        });
        return done(`Domain ${domain.domainName} renewed — new expiry ${newExpiry.toISOString().slice(0, 10)}`);
      }

      // ── HOSTING_RENEW ─────────────────────────────────────────────────────
      case "HOSTING_RENEW": {
        const payload = JSON.parse(job.payload ?? "{}") as { hostingAccountId?: string };
        const account = payload.hostingAccountId
          ? await prisma.hostingAccount.findUnique({ where: { id: payload.hostingAccountId } })
          : job.hostingAccount;
        if (!account) return fail("Hosting account not found in renewal payload");

        const currentExpiry = account.expiryDate ? new Date(account.expiryDate) : new Date();
        const newExpiry = addPeriod(currentExpiry, account.billingPeriod);

        await prisma.hostingAccount.update({
          where: { id: account.id },
          data: { expiryDate: newExpiry, status: "ACTIVE" },
        });
        return done(`Hosting account ${account.domain} renewed — new expiry ${newExpiry.toISOString().slice(0, 10)}`);
      }

      // ── EMAIL_RENEW ───────────────────────────────────────────────────────
      case "EMAIL_RENEW": {
        const payload = JSON.parse(job.payload ?? "{}") as { emailServiceId?: string };
        const service = payload.emailServiceId
          ? await prisma.emailService.findUnique({ where: { id: payload.emailServiceId } })
          : job.emailService;
        if (!service) return fail("Email service not found in renewal payload");

        const currentExpiry = service.expiryDate ? new Date(service.expiryDate) : new Date();
        const newExpiry = addPeriod(currentExpiry, service.billingPeriod);

        // If was suspended due to expiry — reactivate mailboxes
        if (service.status === "SUSPENDED") {
          const mailboxes = await prisma.mailbox.findMany({
            where: { emailServiceId: service.id }, select: { fullEmail: true },
          });
          for (const m of mailboxes) {
            await setMailboxActive(m.fullEmail, true);
          }
        }

        await prisma.emailService.update({
          where: { id: service.id },
          data: { expiryDate: newExpiry, status: "ACTIVE", suspendedAt: null, suspendReason: null },
        });
        return done(`Email service ${service.domain} renewed — new expiry ${newExpiry.toISOString().slice(0, 10)}`);
      }

      default:
        return fail(`Unknown job type: ${job.type}`);
    }
  } catch (err) {
    console.error(`[Provisioning] Job ${jobId} threw:`, err);
    return fail(err instanceof Error ? err.message : "Unexpected provisioning error");
  }
}

/**
 * Trigger a renewal for a service after payment confirmation.
 * Creates a DOMAIN_RENEW / HOSTING_RENEW / EMAIL_RENEW job and runs it.
 */
export async function renewService(opts: {
  type: "DOMAIN" | "HOSTING" | "EMAIL";
  serviceId: string;
  orderId?: string;
}) {
  const jobType = opts.type === "DOMAIN"
    ? "DOMAIN_RENEW"
    : opts.type === "HOSTING"
      ? "HOSTING_RENEW"
      : "EMAIL_RENEW";

  const payloadKey = opts.type === "DOMAIN"
    ? "domainId"
    : opts.type === "HOSTING"
      ? "hostingAccountId"
      : "emailServiceId";

  const job = await prisma.provisioningJob.create({
    data: {
      type: jobType,
      orderId: opts.orderId ?? null,
      ...(opts.type === "HOSTING" ? { hostingAccountId: opts.serviceId } : {}),
      ...(opts.type === "EMAIL" ? { emailServiceId: opts.serviceId } : {}),
      payload: JSON.stringify({ [payloadKey]: opts.serviceId }),
    },
  });

  await processProvisioningJob(job.id);
  return job.id;
}

/**
 * Enqueue a HOSTING_SUSPEND job and run it immediately.
 */
export async function suspendHostingAccount(accountId: string, reason = "Expired — pending payment") {
  const job = await prisma.provisioningJob.create({
    data: {
      type: "HOSTING_SUSPEND",
      hostingAccountId: accountId,
      payload: JSON.stringify({ reason }),
    },
  });
  await processProvisioningJob(job.id);
  return job.id;
}

/**
 * Enqueue a HOSTING_UNSUSPEND job and run it immediately.
 */
export async function unsuspendHostingAccount(accountId: string) {
  const job = await prisma.provisioningJob.create({
    data: {
      type: "HOSTING_UNSUSPEND",
      hostingAccountId: accountId,
      payload: JSON.stringify({}),
    },
  });
  await processProvisioningJob(job.id);
  return job.id;
}

/**
 * Enqueue a HOSTING_CHANGE_PACKAGE job and run it immediately.
 */
export async function changeHostingPackage(opts: {
  accountId: string;
  newPackageId: string;
  whmPackageName: string;
}) {
  const account = await prisma.hostingAccount.findUnique({ where: { id: opts.accountId } });
  if (!account?.username) throw new Error("Account not provisioned yet");

  const job = await prisma.provisioningJob.create({
    data: {
      type: "HOSTING_CHANGE_PACKAGE",
      hostingAccountId: opts.accountId,
      payload: JSON.stringify({ newPackageId: opts.newPackageId, whmPackageName: opts.whmPackageName }),
    },
  });
  await processProvisioningJob(job.id);
  return job.id;
}
