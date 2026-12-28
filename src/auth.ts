import NextAuth, { CredentialsSignin } from "next-auth";
import Google from "next-auth/providers/google";
import Credentials from "next-auth/providers/credentials";
import { PrismaAdapter } from "@auth/prisma-adapter";
import { prisma } from "@/lib/db";
import { userFromEmailCode, type EmailCodeProblem } from "@/lib/services/email-code";
import { userFromHelperKey } from "@/lib/services/helper-invites";
import { isSuperAdminEmail } from "@/lib/super-admin";

/** Email-only login for local testing of several roles. Never on in production. */
export const devLoginEnabled =
  process.env.NODE_ENV !== "production" && process.env.AUTH_DEV_LOGIN === "true";

class EmailCodeError extends CredentialsSignin {
  constructor(problem: EmailCodeProblem) {
    super();
    this.code = problem;
  }
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  adapter: PrismaAdapter(prisma),
  // JWT holds only the user id; role, status and permissions are read from Postgres per request.
  session: { strategy: "jwt" },
  trustHost: true,
  pages: { signIn: "/" },
  providers: [
    // Without this Google silently reuses the account that is already signed in, so nobody could switch.
    // Linking by email is safe here: Google and the emailed code both prove who owns the address (see signIn below).
    Google({ authorization: { params: { prompt: "select_account" } }, allowDangerousEmailAccountLinking: true }),
    Credentials({
      id: "email-code",
      name: "Email code",
      credentials: { email: { label: "Email" }, code: { label: "Code" } },
      async authorize(creds) {
        const result = await userFromEmailCode(creds?.email, creds?.code);
        if (!result.user) throw new EmailCodeError(result.problem);
        return { id: result.user.id, email: result.user.email, name: result.user.name };
      },
    }),
    // Only for helpers with a personal invitation, after WhatsApp showed that they have the invited number.
    Credentials({
      id: "helper",
      name: "WhatsApp",
      credentials: { key: { label: "Key" } },
      async authorize(creds) {
        const user = await userFromHelperKey(creds?.key);
        return user && { id: user.id, name: user.name };
      },
    }),
    ...(devLoginEnabled
      ? [
          Credentials({
            id: "dev",
            name: "Dev login",
            credentials: { email: { label: "Email" }, name: { label: "Name" } },
            async authorize(creds) {
              const email = String(creds?.email ?? "").trim().toLowerCase();
              if (!/^[^@\s]+@[^@\s]+$/.test(email)) return null;
              const name = String(creds?.name ?? "").trim() || email.split("@")[0];
              const user = await prisma.user.upsert({
                where: { email },
                update: {},
                create: { email, name },
              });
              return { id: user.id, email: user.email, name: user.name };
            },
          }),
        ]
      : []),
  ],
  callbacks: {
    signIn({ account, profile }) {
      return account?.provider !== "google" || profile?.email_verified === true;
    },
    async jwt({ token, user }) {
      if (user?.id) token.uid = user.id;
      return token;
    },
    async session({ session, token }) {
      if (token.uid && session.user) (session.user as { id?: string }).id = token.uid as string;
      return session;
    },
  },
  events: {
    async signIn({ user }) {
      if (user.id && isSuperAdminEmail(user.email)) {
        await prisma.user.update({ where: { id: user.id }, data: { isSuperAdmin: true } });
      }
    },
  },
});
