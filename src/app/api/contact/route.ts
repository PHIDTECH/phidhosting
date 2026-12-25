import { NextResponse } from "next/server";
import { z } from "zod";
import { sendMail } from "@/lib/mailer";

const schema = z.object({
  name: z.string().min(2).max(100),
  email: z.string().email().max(150),
  subject: z.string().min(2).max(200),
  message: z.string().min(10).max(5000),
});

export async function POST(req: Request) {
  try {
    const body = schema.parse(await req.json());

    const sent = await sendMail({
      to: "support@phidhosting.com",
      subject: `[Contact Form] ${body.subject}`,
      replyTo: body.email,
      text: [
        `Name: ${body.name}`,
        `Email: ${body.email}`,
        `Subject: ${body.subject}`,
        "",
        body.message,
      ].join("\n"),
    });

    if (!sent) {
      return NextResponse.json(
        { error: "Email delivery is temporarily unavailable. Please reach us on WhatsApp +255 744 741 874 or email support@phidhosting.com directly." },
        { status: 503 }
      );
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: "Please fill in all fields correctly." }, { status: 400 });
    }
    console.error("[Contact]", err);
    return NextResponse.json(
      { error: "Message could not be sent. Please try WhatsApp +255 744 741 874 or email support@phidhosting.com." },
      { status: 500 }
    );
  }
}
