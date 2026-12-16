import bcrypt from "bcryptjs";
import { StringDecoder } from "node:string_decoder";
import { closeDatabase, initializeDatabase, store } from "./db.js";

const readHidden = prompt => new Promise((resolve, reject) => {
  const input = process.stdin;
  const output = process.stdout;
  if (!input.isTTY || typeof input.setRawMode !== "function") {
    reject(new Error("Run this command in an interactive terminal so the password can be entered privately."));
    return;
  }

  let value = "";
  const decoder = new StringDecoder("utf8");
  output.write(prompt);
  const finish = error => {
    input.off("data", onData);
    input.setRawMode(false);
    input.pause();
    output.write("\n");
    if (error) reject(error);
    else resolve(value);
  };
  const onData = chunk => {
    for (const character of decoder.write(chunk)) {
      if (character === "\u0003") {
        finish(new Error("Password reset cancelled."));
        return;
      }
      if (character === "\r" || character === "\n") {
        finish();
        return;
      }
      if (character === "\u007f" || character === "\b") {
        if (value.length) {
          value = Array.from(value).slice(0, -1).join("");
          output.write("\b \b");
        }
      } else if (character >= " " && character !== "\u007f") {
        value += character;
        output.write("*");
      }
    }
  };

  input.setRawMode(true);
  input.resume();
  input.on("data", onData);
});

try {
  await initializeDatabase();
  const email = "admin@pickupx.co.zm";
  const admins = (await store.list("users", { email })).filter(user => user.role === "admin");
  if (admins.length > 1) {
    throw new Error(`Found multiple administrator accounts for ${email}; clean up the duplicate accounts first.`);
  }
  if (admins.length === 0) {
    const existingEmail = (await store.list("users", { email })).length;
    if (existingEmail) {
      throw new Error(`An account already uses ${email}, but it is not an administrator.`);
    }
  }

  const password = await readHidden("New administrator password (12+ characters; up to 72 UTF-8 bytes): ");
  if (Array.from(password).length < 12 || Buffer.byteLength(password, "utf8") > 72) {
    throw new Error("Use at least 12 characters and no more than 72 UTF-8 bytes.");
  }
  const confirmation = await readHidden("Confirm new administrator password: ");
  if (password !== confirmation) throw new Error("The passwords did not match.");

  const hash = await bcrypt.hash(password, 12);
  if (admins.length === 1) {
    await store.update("users", admins[0].id, { password: hash });
  } else {
    await store.insert("users", {
      id: "usr-admin",
      name: "Administrator",
      email,
      phone: "",
      role: "admin",
      password: hash,
      status: "Active",
      avatar: "AD",
      verified: true,
      createdAt: new Date().toISOString()
    });
  }
  console.log("Administrator password updated. Sign in with the new password.");
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await closeDatabase();
}
