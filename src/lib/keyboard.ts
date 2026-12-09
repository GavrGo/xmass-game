// Экранная клавиатура: пока в поле ввода есть фокус, на <html> висит класс kb-open.
// По нему прячется нижнее меню — иначе в Telegram оно выезжает над клавиатурой и закрывает поле.
// Поле в фокусе прокручивается в середину видимой части экрана.
// Подключается один раз в main.tsx.
const этоПоле = (эл: EventTarget | null) =>
  эл instanceof HTMLElement && (эл.tagName === "TEXTAREA" || (эл.tagName === "INPUT" && !["checkbox", "radio", "file", "button", "submit", "range"].includes((эл as HTMLInputElement).type)));

if (typeof document !== "undefined") {
  document.addEventListener("focusin", (e) => {
    if (!этоПоле(e.target)) return;
    document.documentElement.classList.add("kb-open");
    // клавиатура выезжает ~300 мс — после этого держим поле посередине видимой части экрана
    const поле = e.target as HTMLElement;
    setTimeout(() => { if (document.activeElement === поле) поле.scrollIntoView({ block: "center", behavior: "smooth" }); }, 320);
  });
  document.addEventListener("focusout", () => {
    // фокус может сразу перейти в соседнее поле — проверяем на следующем кадре
    setTimeout(() => { if (!этоПоле(document.activeElement)) document.documentElement.classList.remove("kb-open"); }, 50);
  });
}
export {};
