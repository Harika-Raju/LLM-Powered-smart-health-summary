import React from "react";
import { Routes, Route } from "react-router-dom";
import { LandingPage } from "./LandingPage";
import { HomePage } from "./HomePage";


const App: React.FC = () => {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/home" element={<HomePage />} />
    </Routes>
  );
};

export default App;


