import { hash, verify } from "@node-rs/argon2";
import { Prisma } from "@prisma/client";
import jwt from "jsonwebtoken";
import { prisma } from "../../config/prisma";
import type { LoginInput, RegisterInput } from "./auth.validation";
import { createHash, randomBytes, randomUUID } from "crypto";
import { createEmailVerificationToken } from "../email-verification/email-verification.service";

// export class AuthService {
//   async register(input: RegisterInput) {
//     const existingUser = await prisma.user.findUnique({
//       where: { email: input.email },
//     });

//     if (existingUser) {
//       throw new Error("An account with this email already exists.");
//     }

//     const passwordHash = await hash(input.password);

//     try {
//       return await prisma.user.create({
//         data: {
//           firstName: input.firstName,
//           lastName: input.lastName,
//           email: input.email,
//           passwordHash,
//         },
//         select: {
//           id: true,
//           firstName: true,
//           lastName: true,
//           email: true,
//           createdAt: true,
//         },
//       });
//     } catch (error) {
//       if (
//         error instanceof Prisma.PrismaClientKnownRequestError &&
//         error.code === "P2002"
//       ) {
//         throw new Error("An account with this email already exists.");
//       }
//       throw error;
//     }
//   }

//   async login(input: LoginInput) {
//     const user = await prisma.user.findUnique({
//       where: { email: input.email },
//     });

//     if (!user || !user.passwordHash || !user.isActive) {
//       throw new Error("INVALID_CREDENTIALS");
//     }

//     const isPasswordValid = await verify(user.passwordHash, input.password);
//     if (!isPasswordValid) {
//       throw new Error("INVALID_CREDENTIALS");
//     }

//     const secret = process.env.JWT_ACCESS_SECRET;
//     if (!secret) {
//       throw new Error("JWT_ACCESS_SECRET is not configured");
//     }

//     const accessToken = jwt.sign({ sub: user.id, email: user.email }, secret, {
//       expiresIn: "15m",
//     });

//     return {
//       accessToken,
//       user: {
//         id: user.id,
//         firstName: user.firstName,
//         lastName: user.lastName,
//         email: user.email,
//       },
//     };
//   }
// }

// export const authService = new AuthService();

// import { hash, verify } from "@node-rs/argon2";
// import { Prisma } from "@prisma/client";
// import jwt from "jsonwebtoken";
// import { createHash, randomBytes, randomUUID } from "crypto";

// import { prisma } from "../../config/prisma";
// import type { LoginInput, RegisterInput } from "./auth.validation";

const REFRESH_TOKEN_TTL = 7 * 24 * 60 * 60 * 1000;

function hashRefreshToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function generateRefreshToken(): string {
  return randomBytes(64).toString("base64url");
}

function generateAccessToken(user: { id: string; email: string }) {
  const secret = process.env.JWT_ACCESS_SECRET;

  if (!secret) {
    throw new Error("JWT_ACCESS_SECRET is not configured");
  }

  return jwt.sign(
    {
      sub: user.id,
      email: user.email,
    },
    secret,
    {
      expiresIn: "15m",
    },
  );
}

export class AuthService {
  async register(input: RegisterInput) {
    const existingUser = await prisma.user.findUnique({
      where: { email: input.email },
    });

    if (existingUser) {
      throw new Error("An account with this email already exists.");
    }

    const passwordHash = await hash(input.password);

    try {
      const user = await prisma.user.create({
        data: {
          firstName: input.firstName,
          lastName: input.lastName,
          email: input.email,
          passwordHash,
        },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
          createdAt: true,
        },
      });

      const verificationUrl = await createEmailVerificationToken(user.id, user.email);
      // Expose the link only in development, where no email provider is configured.
      return process.env.NODE_ENV === "production" ? user : { ...user, devVerificationUrl: verificationUrl };
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        throw new Error("An account with this email already exists.");
      }

      throw error;
    }
  }

  private async issueRefreshToken(userId: string, familyId: string) {
    const token = generateRefreshToken();

    await prisma.refreshToken.create({
      data: {
        userId,
        familyId,
        tokenHash: hashRefreshToken(token),
        expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL),
      },
    });

    return token;
  }

  async login(input: LoginInput) {
    const user = await prisma.user.findUnique({
      where: { email: input.email },
    });

    if (!user || !user.passwordHash || !user.isActive) {
      throw new Error("INVALID_CREDENTIALS");
    }

    const isPasswordValid = await verify(user.passwordHash, input.password);

    if (!isPasswordValid) {
      throw new Error("INVALID_CREDENTIALS");
    }

    const accessToken = generateAccessToken(user);

    const refreshToken = await this.issueRefreshToken(user.id, randomUUID());

    return {
      accessToken,
      refreshToken,
      user: {
        id: user.id,
        firstName: user.firstName,
        lastName: user.lastName,
        email: user.email,
      },
    };
  }

  async refresh(token: string) {
    const tokenHash = hashRefreshToken(token);

    const storedToken = await prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });

    if (!storedToken) {
      throw new Error("INVALID_REFRESH_TOKEN");
    }

    const now = new Date();

    // A revoked token being presented again indicates possible reuse.
    if (storedToken.revokedAt) {
      await prisma.refreshToken.updateMany({
        where: {
          familyId: storedToken.familyId,
          revokedAt: null,
        },
        data: {
          revokedAt: now,
        },
      });

      throw new Error("REFRESH_TOKEN_REUSE_DETECTED");
    }

    if (storedToken.expiresAt <= now || !storedToken.user.isActive) {
      await prisma.refreshToken.updateMany({
        where: {
          familyId: storedToken.familyId,
          revokedAt: null,
        },
        data: {
          revokedAt: now,
        },
      });

      throw new Error("INVALID_REFRESH_TOKEN");
    }

    const newRefreshToken = generateRefreshToken();
    const newTokenHash = hashRefreshToken(newRefreshToken);

    // Atomically revoke the old token and create its replacement.
    const rotated = await prisma.$transaction(async (tx) => {
      const result = await tx.refreshToken.updateMany({
        where: {
          id: storedToken.id,
          revokedAt: null,
          expiresAt: { gt: now },
        },
        data: {
          revokedAt: now,
        },
      });

      if (result.count !== 1) {
        return false;
      }

      await tx.refreshToken.create({
        data: {
          userId: storedToken.userId,
          familyId: storedToken.familyId,
          tokenHash: newTokenHash,
          expiresAt: new Date(now.getTime() + REFRESH_TOKEN_TTL),
        },
      });

      return true;
    });

    if (!rotated) {
      await prisma.refreshToken.updateMany({
        where: {
          familyId: storedToken.familyId,
          revokedAt: null,
        },
        data: {
          revokedAt: now,
        },
      });

      throw new Error("REFRESH_TOKEN_REUSE_DETECTED");
    }

    return {
      accessToken: generateAccessToken(storedToken.user),
      refreshToken: newRefreshToken,
    };
  }

  async logout(token?: string) {
    if (!token) {
      return;
    }

    await prisma.refreshToken.updateMany({
      where: {
        tokenHash: hashRefreshToken(token),
        revokedAt: null,
      },
      data: {
        revokedAt: new Date(),
      },
    });
  }

  async getCurrentUser(userId: string) {
    const user = await prisma.user.findUnique({
      where: {
        id: userId,
      },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        email: true,
        phone: true,
        isActive: true,
        isSuperAdmin: true,
        createdAt: true,
        emailVerifiedAt: true,
        memberships: {
          where: {
            isActive: true,
            organization: {
              isActive: true,
            },
          },
          select: {
            id: true,
            role: true,
            organization: {
              select: {
                id: true,
                name: true,
                slug: true,
              },
            },
          },
        },
      },
    });

    if (!user || !user.isActive) {
      throw new Error("USER_NOT_FOUND");
    }

    return user;
  }
}

export const authService = new AuthService();
