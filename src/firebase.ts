// Import the functions you need from the SDKs you need
import { initializeApp } from "firebase/app";
import { getAuth, GoogleAuthProvider } from "firebase/auth";
// TODO: Add SDKs for Firebase products that you want to use
// https://firebase.google.com/docs/web/setup#available-libraries

// Your web app's Firebase configuration
// For Firebase JS SDK v7.20.0 and later, measurementId is optional
const firebaseConfig = {
  apiKey: "AIzaSyBbZjIpCrleXR1zGi603_4A90y1NDt3A84",
  authDomain: "medico-27fc8.firebaseapp.com",
  projectId: "medico-27fc8",
  storageBucket: "medico-27fc8.firebasestorage.app",
  messagingSenderId: "458439034782",
  appId: "1:458439034782:web:7dc7307fed6b363379b88f",
  measurementId: "G-BN0K6SCET8"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
