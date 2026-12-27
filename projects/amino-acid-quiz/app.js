/* Shows the questions from questions.js and keeps the score */

const $ = id => document.getElementById(id);
let current = null, answered = 0, correct = 0, streak = 0, best = 0;
try { best = Number(localStorage.getItem("amino-acid-quiz-best")) || 0; } catch { /* storage is blocked */ }

function part(className, text) {
    const s = document.createElement("span");
    s.className = className;
    s.textContent = text;
    return s;
}

function showScore() {
    $("score").textContent = `${correct} / ${answered}`;
    $("streak").textContent = streak;
    $("best").textContent = best;
}

function showQuestion() {
    current = newQuestion();
    $("topic").textContent = current.topic;
    $("question").textContent = current.question;
    $("result").textContent = "";
    $("next").hidden = true;
    $("options").replaceChildren(...current.options.map((option, i) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "option";
        b.append(part("key", i + 1), part("text", option.text));
        b.onclick = () => answer(i);
        return b;
    }));
    scrollTo(0, 0);
}

function answer(chosen) {
    const buttons = [...$("options").children];
    if (!buttons[chosen] || !$("next").hidden) return;
    const isRight = current.options[chosen].text === current.right;

    current.options.forEach((option, i) => {
        const b = buttons[i], right = option.text === current.right;
        b.disabled = true;
        if (option.note) b.append(part("note", option.note));
        if (right || i === chosen) {
            b.classList.add(right ? "right" : "wrong");
            b.querySelector(".key").textContent = right ? "✓" : "✗";
        }
    });

    answered++;
    if (isRight) { correct++; streak++; } else streak = 0;
    if (streak > best) {
        best = streak;
        try { localStorage.setItem("amino-acid-quiz-best", best); } catch { /* storage is blocked */ }
    }
    showScore();

    const title = document.createElement("strong");
    title.textContent = isRight ? "Correct" : `The answer is ${/^[A-Z][a-z]/.test(current.right) ? current.right.toLowerCase() : current.right}`;
    $("result").replaceChildren(title, current.why);
    $("next").hidden = false;
    $("next").focus({ preventScroll: true }); // Enter goes to the next question
}

$("next").onclick = showQuestion;
addEventListener("keydown", e => {
    if (/^[1-4]$/.test(e.key) && !e.metaKey && !e.ctrlKey && !e.altKey) answer(e.key - 1);
});

showScore();
showQuestion();
