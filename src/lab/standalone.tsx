// Стенд 3D-кубика отдельной страницей (dev): dice-lab.html — тот же экран, что /lab/dice3d в игре, без входа в игру.
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import "../index.css";
import DiceLab from "../screens/DiceLab";
createRoot(document.getElementById("root")!).render(<MemoryRouter><DiceLab /></MemoryRouter>);
