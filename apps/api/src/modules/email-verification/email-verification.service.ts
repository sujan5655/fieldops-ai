import { createHash, randomBytes } from "crypto";
import { prisma } from "../../config/prisma";

const TOKEN_EXPIRY_HOURS = 24;

export async function createEmailVerificationToken(
  userId: string,
  email: string,
) {
  // Invalidate previous unused verification tokens.
  await prisma.emailVerificationToken.updateMany({
    where: {
      userId,
      usedAt: null,
    },
    data: {
      expiresAt: new Date(),
    },
  });

  // Generate a secure random token.
  const token = randomBytes(32).toString("hex");

  // Store only the hash, never the raw token.
  const tokenHash = createHash("sha256").update(token).digest("hex");

  const expiresAt = new Date(Date.now() + TOKEN_EXPIRY_HOURS * 60 * 60 * 1000);

  await prisma.emailVerificationToken.create({
    data: {
      userId,
      tokenHash,
      expiresAt,
    },
  });

  // Development only: replace this with an email provider later.
  const verificationUrl =
    `${process.env.CLIENT_URL?.split(",")[0] || "http://localhost:3000"}` +
    `/verify-email?token=${token}`;

  console.log("\n--- EMAIL VERIFICATION (DEVELOPMENT) ---");
  console.log(`To: ${email}`);
  console.log(`Verification link: ${verificationUrl}`);
  console.log("----------------------------------------\n");

  return verificationUrl;
}

export async function verifyEmailToken(token: string) {
  const tokenHash = createHash("sha256").update(token).digest("hex");

  const verificationToken = await prisma.emailVerificationToken.findUnique({
    where: { tokenHash },
    include: { user: true },
  });

  if (!verificationToken) {
    throw new Error("INVALID_VERIFICATION_TOKEN");
  }

  if (verificationToken.usedAt) {
    throw new Error("VERIFICATION_TOKEN_ALREADY_USED");
  }

  if (verificationToken.expiresAt <= new Date()) {
    throw new Error("VERIFICATION_TOKEN_EXPIRED");
  }

  if (verificationToken.user.emailVerifiedAt) {
    throw new Error("EMAIL_ALREADY_VERIFIED");
  }

  // Update both records atomically.
  await prisma.$transaction([
    prisma.emailVerificationToken.update({
      where: { id: verificationToken.id },
      data: { usedAt: new Date() },
    }),
    prisma.user.update({
      where: { id: verificationToken.userId },
      data: { emailVerifiedAt: new Date() },
    }),
  ]);

  return { email: verificationToken.user.email };
}
