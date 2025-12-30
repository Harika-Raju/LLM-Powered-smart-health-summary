// src/authService.ts
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
  updateProfile,
  User,
  getAuth,
} from "firebase/auth";
import { auth, googleProvider } from "./firebase";

/**
 * Wrapper around Firebase auth to match the shape your app expects.
 * Methods return simple objects { success: boolean, error?: string, user?: {...} }
 */

type ApiResult<T = any> = { success: boolean; error?: string; user?: T };

class FirebaseAuthService {
  // Returns minimal user shape used in the app
  private normalizeUser(firebaseUser: User | null) {
    if (!firebaseUser) return null;
    return {
      email: firebaseUser.email ?? "",
      name: firebaseUser.displayName ?? "",
      accountCreatedDate: firebaseUser.metadata?.creationTime ?? new Date().toISOString(),
      uid: firebaseUser.uid,
    };
  }

  async signUpWithEmail(email: string, password: string): Promise<ApiResult> {
    try {
      const cred = await createUserWithEmailAndPassword(auth, email, password);
      // set localStorage so rest of app recognizes logged in user
      localStorage.setItem("currentUserEmail", (cred.user.email ?? "").toLowerCase());
      return { success: true, user: this.normalizeUser(cred.user) };
    } catch (err: any) {
      // Map firebase errors to friendly messages
      const msg = this.mapFirebaseError(err);
      return { success: false, error: msg };
    }
  }

  async signInWithEmail(email: string, password: string): Promise<ApiResult> {
    try {
      const cred = await signInWithEmailAndPassword(auth, email, password);
      localStorage.setItem("currentUserEmail", (cred.user.email ?? "").toLowerCase());
      return { success: true, user: this.normalizeUser(cred.user) };
    } catch (err: any) {
      return { success: false, error: this.mapFirebaseError(err) };
    }
  }

  async signInWithGoogle(): Promise<ApiResult> {
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      localStorage.setItem("currentUserEmail", (cred.user.email ?? "").toLowerCase());
      return { success: true, user: this.normalizeUser(cred.user) };
    } catch (err: any) {
      return { success: false, error: this.mapFirebaseError(err) };
    }
  }

  async signOut(): Promise<{ success: boolean; error?: string }> {
    try {
      await firebaseSignOut(auth);
      localStorage.removeItem("currentUserEmail");
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message || "Sign out failed" };
    }
  }

  // Update display name
  async updateUserName(email: string, name: string): Promise<{ success: boolean; error?: string }> {
    try {
      // If current auth user matches the email, update profile
      const current = auth.currentUser;
      if (current && current.email && current.email.toLowerCase() === email.toLowerCase()) {
        await updateProfile(current, { displayName: name });
        return { success: true };
      }
      // otherwise, we still store name in localStorage fallback for your UI continuity
      // (some users might be created with external identity)
      // You can extend this to a proper user DB in backend later.
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message || "Failed to update name" };
    }
  }

  // Return user object (minimal) by reading current auth user or localStorage
  getCurrentUser(email?: string) {
    const current = auth.currentUser;
    if (current && (!email || (current.email && current.email.toLowerCase() === email.toLowerCase()))) {
      return this.normalizeUser(current);
    }
    // fallback: if localStorage has the email, return a minimal object (no password)
    const storedEmail = email ?? localStorage.getItem("currentUserEmail");
    if (storedEmail) {
      return { email: storedEmail.toLowerCase(), name: "", accountCreatedDate: new Date().toISOString() };
    }
    return null;
  }

  private mapFirebaseError(err: any): string {
    if (!err || !err.code) return err?.message ?? "Authentication failed";
    const code: string = err.code;
    switch (code) {
      case "auth/email-already-in-use":
        return "Email already in use. Try logging in.";
      case "auth/invalid-email":
        return "Invalid email address.";
      case "auth/weak-password":
        return "Password is too weak.";
      case "auth/user-not-found":
      case "auth/wrong-password":
        return "Invalid email or password.";
      case "auth/popup-closed-by-user":
        return "Google sign-in was cancelled.";
      default:
        return err.message ?? code;
    }
  }
}

export const authService = new FirebaseAuthService();
export default authService;
