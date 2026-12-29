import { Request, Response } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { readJSON, writeJSON } from "../services/db.js";
import {
  determineNewUserRole,
  normalizeUsername,
  resolveUserRole,
  validateRegistrationInput,
} from "../../utils/authRules.js";

const JWT_SECRET = process.env.JWT_SECRET || "tigergp-panel-super-secret";

let usersWriteChain: Promise<void> = Promise.resolve();
function withUsersWriteLock<T>(fn: () => Promise<T>): Promise<T> {
  const next = usersWriteChain.then(fn, fn);
  usersWriteChain = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

export const getSetupStatus = async (_req: Request, res: Response) => {
  try {
    const users = (await readJSON("users.json")) || [];
    res.json({ needsOwner: Array.isArray(users) ? users.length === 0 : true });
  } catch {
    res.json({ needsOwner: false });
  }
};

export const register = async (req: Request, res: Response) => {
  const validated = validateRegistrationInput(req.body || {});
  if (validated.ok === false) {
    res.status(400).json({ error: validated.error });
    return;
  }

  try {
    const result = await withUsersWriteLock(async () => {
      const users = (await readJSON("users.json")) || [];
      const userList = Array.isArray(users) ? users : [];
      const isFirstUser = userList.length === 0;

      if (!isFirstUser) {
        const settings = (await readJSON("settings.json")) || {};
        if (settings.enableRegistration === false) {
          return { status: 403 as const, body: { error: "User registration is currently disabled by administrator." } };
        }
      }

      const existingUser = userList.find(
        (u: any) => u.username && u.username.toLowerCase() === validated.username.toLowerCase()
      );
      if (existingUser) {
        return { status: 400 as const, body: { error: "Username is already taken" } };
      }

      const hashedPassword = await bcrypt.hash(validated.password, 10);
      const role = determineNewUserRole(userList);

      const newUser = {
        id: "user-" + Date.now() + "-" + Math.random().toString(36).substring(2, 7),
        username: validated.username,
        password: hashedPassword,
        role,
        passwordVersion: 0,
        createdAt: new Date().toISOString(),
      };

      userList.push(newUser);
      await writeJSON("users.json", userList);

      return {
        status: 201 as const,
        body: {
          message:
            role === "owner"
              ? "Owner account created successfully!"
              : "User registered successfully",
          user: { id: newUser.id, username: newUser.username, role: newUser.role },
        },
      };
    });

    res.status(result.status).json(result.body);
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Failed to register account" });
  }
};

export const login = async (req: Request, res: Response) => {
  const cleanUsername = normalizeUsername(req.body?.username);
  const password = typeof req.body?.password === "string" ? req.body.password : "";

  if (!cleanUsername || !password) {
    res.status(400).json({ error: "Username and password required" });
    return;
  }

  const users = (await readJSON("users.json")) || [];
  const userList = Array.isArray(users) ? users : [];
  if (userList.length === 0) {
    res.status(401).json({ error: "No accounts exist yet. Please register the first account to become Owner." });
    return;
  }

  const user = userList.find(
    (u: any) => u.username && u.username.toLowerCase() === cleanUsername.toLowerCase()
  );

  if (!user || !user.password) {
    res.status(401).json({ error: "Invalid username or password" });
    return;
  }

  const isMatch = await bcrypt.compare(password, user.password);
  if (!isMatch) {
    res.status(401).json({ error: "Invalid username or password" });
    return;
  }

  const role = resolveUserRole(user.role);
  const token = jwt.sign(
    { id: user.id, username: user.username, role, passwordVersion: user.passwordVersion || 0 },
    JWT_SECRET,
    { expiresIn: "7d" }
  );

  res.json({ token, user: { id: user.id, username: user.username, role } });
};

export const logout = (req: Request, res: Response) => {
  res.json({ message: "Logged out" });
};

export const getMe = async (req: Request, res: Response) => {
  const reqUser = (req as any).user;
  if (reqUser && reqUser.id !== "temp-admin") {
    const users = await readJSON("users.json") || [];
    const dbUser = users.find((u: any) => u.id === reqUser.id);
    if (dbUser) {
      return res.json({
        user: {
          ...reqUser,
          googleId: dbUser.googleId || null,
          isGoogleUser: !!(dbUser.googleId || !dbUser.password)
        }
      });
    }
  }
  res.json({ user: reqUser });
};

export const getUsers = async (req: Request, res: Response) => {
  const users = (await readJSON("users.json")) || [];
  const userList = Array.isArray(users) ? users : [];
  res.json(
    userList.map((u: any) => ({
      id: u.id,
      username: u.username,
      role: resolveUserRole(u.role),
      isGoogleUser: !!u.googleId,
    }))
  );
};

export const changeUsername = async (req: Request, res: Response) => {
  const reqUser = (req as any).user;
  const { newUsername } = req.body;

  if (!newUsername || typeof newUsername !== "string" || newUsername.trim().length < 3) {
    return res.status(400).json({ error: "Username must be at least 3 characters long." });
  }

  const cleanUsername = newUsername.trim();

  if (reqUser.id === "temp-admin") {
    return res.status(400).json({ error: "Cannot change username of default admin account." });
  }

  const users = await readJSON("users.json") || [];
  const userIndex = users.findIndex((u: any) => u.id === reqUser.id);

  if (userIndex === -1) {
    return res.status(404).json({ error: "User not found" });
  }

  if (!users[userIndex].googleId) {
    return res.status(400).json({ error: "Username change is only available for Google authenticated accounts." });
  }

  const existingUser = users.find((u: any) => u.id !== reqUser.id && u.username && u.username.toLowerCase() === cleanUsername.toLowerCase());
  if (existingUser) {
    return res.status(400).json({ error: `Username '${cleanUsername}' is already taken.` });
  }

  users[userIndex].username = cleanUsername;
  await writeJSON("users.json", users);

  res.json({ success: true, username: cleanUsername });
};

export const changePassword = async (req: Request, res: Response) => {
  const reqUser = (req as any).user;
  const { oldPassword, newPassword } = req.body;
  
  if (reqUser.id === "temp-admin") {
    return res.status(400).json({ error: "Cannot change password of default admin account. Create a new admin user instead." });
  }

  const users = await readJSON("users.json") || [];
  const userIndex = users.findIndex((u: any) => u.id === reqUser.id);
  
  if (userIndex === -1) {
    return res.status(404).json({ error: "User not found" });
  }

  if (users[userIndex].googleId || !users[userIndex].password) {
    return res.status(400).json({ error: "Password change is disabled for Google Auth accounts." });
  }

  if (!newPassword || newPassword.length < 8) {
    return res.status(400).json({ error: "New password must be at least 8 characters" });
  }
  
  const isMatch = await bcrypt.compare(oldPassword || "", users[userIndex].password);
  if (!isMatch) {
    return res.status(401).json({ error: "Incorrect old password" });
  }

  // Use dynamic import for writeJSON since it's in another file
  const { writeJSON } = await import("../services/db.js");
  const hashedPassword = await bcrypt.hash(newPassword, 10);
  
  users[userIndex].password = hashedPassword;
  users[userIndex].passwordVersion = (users[userIndex].passwordVersion || 0) + 1;
  await writeJSON("users.json", users);
  
  res.json({ success: true });
};

export const googleLogin = async (req: Request, res: Response) => {
  const { email, googleId, photoURL } = req.body || {};

  if (!email || typeof email !== "string") {
    res.status(400).json({ error: "Google email is required" });
    return;
  }

  const settings = (await readJSON("settings.json")) || {};
  if (settings.enableGoogleLogin === false) {
    res.status(403).json({ error: "Google Login is disabled on this panel." });
    return;
  }

  const emailPrefix = email.split("@")[0].replace(/[^a-zA-Z0-9_.-]/g, "");
  const baseUsername = (emailPrefix || "user").slice(0, 28);

  const user = await withUsersWriteLock(async () => {
    const users = (await readJSON("users.json")) || [];
    const userList = Array.isArray(users) ? users : [];

    // Match only verified Google identity or linked email (never hijack by username alone)
    let matched = userList.find(
      (u: any) =>
        (googleId && u.googleId && u.googleId === googleId) ||
        (u.email && u.email.toLowerCase() === email.toLowerCase())
    );

    if (!matched) {
      const role = determineNewUserRole(userList);
      let candidateUsername = baseUsername;
      let suffix = 1;
      while (
        userList.some(
          (u: any) => u.username && u.username.toLowerCase() === candidateUsername.toLowerCase()
        )
      ) {
        candidateUsername = `${baseUsername.slice(0, 24)}_${suffix++}`;
      }

      matched = {
        id: "google-user-" + Date.now() + "-" + Math.random().toString(36).substring(2, 7),
        username: candidateUsername,
        email,
        googleId: googleId || null,
        role,
        avatar: photoURL || "",
        passwordVersion: 0,
        createdAt: new Date().toISOString(),
      };
      userList.push(matched);
      await writeJSON("users.json", userList);
    } else {
      let updated = false;
      if (!matched.email) { matched.email = email; updated = true; }
      if (googleId && !matched.googleId) { matched.googleId = googleId; updated = true; }
      if (photoURL && !matched.avatar) { matched.avatar = photoURL; updated = true; }
      if (updated) {
        await writeJSON("users.json", userList);
      }
    }

    return matched;
  });

  const role = resolveUserRole(user.role);
  const token = jwt.sign(
    { id: user.id, username: user.username, role, passwordVersion: user.passwordVersion || 0 },
    JWT_SECRET,
    { expiresIn: "7d" }
  );

  res.json({
    token,
    user: {
      id: user.id,
      username: user.username,
      role,
      email: user.email,
      avatar: user.avatar,
      googleId: user.googleId,
      isGoogleUser: true,
    },
  });
};
