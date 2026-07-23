let currentThreadId = localStorage.getItem("travel_thread_id") || null;
let latestAnswerMarkdown = "";
let agentCards = {};

const AGENT_DISPLAY_ORDER = ["flight_agent", "hotel_agent", "itinerary_agent", "final_agent"];

function setPrompt(text) {
    document.getElementById("userInput").value = text;
}

function setLoading(isLoading) {
    const sendBtn = document.getElementById("sendBtn");
    const btnText = document.getElementById("btnText");
    const btnLoader = document.getElementById("btnLoader");
    sendBtn.disabled = isLoading;
    if (isLoading) {
        btnText.classList.add("hidden");
        btnLoader.classList.remove("hidden");
    } else {
        btnText.classList.remove("hidden");
        btnLoader.classList.add("hidden");
    }
}

function showError(message) {
    const errorBox = document.getElementById("errorBox");
    errorBox.textContent = message;
    errorBox.classList.remove("hidden");
}

function hideError() {
    const errorBox = document.getElementById("errorBox");
    errorBox.classList.add("hidden");
    errorBox.textContent = "";
}

function showResult(answer, threadId) {
    latestAnswerMarkdown = answer;
    const resultSection = document.getElementById("resultSection");
    const resultBox = document.getElementById("resultBox");
    const threadInfo = document.getElementById("threadInfo");
    if (typeof marked !== "undefined") {
        resultBox.innerHTML = marked.parse(answer);
    } else {
        resultBox.innerText = answer;
    }
    threadInfo.textContent = "Thread ID: " + threadId;
    resultSection.classList.remove("hidden");
    resultSection.scrollIntoView({ behavior: "smooth", block: "start" });
}

function createAgentCard(agentId, label, icon) {
    const container = document.getElementById("stepsContainer");
    const card = document.createElement("div");
    card.className = "agent-step-card pending";
    card.id = "card-" + agentId;

    card.innerHTML = `
        <div class="agent-step-header">
            <div class="agent-step-icon">${icon}</div>
            <div class="agent-step-info">
                <div class="agent-step-name">${label}</div>
                <div class="agent-step-status">Waiting...</div>
            </div>
            <div class="agent-step-indicator">
                <span class="agent-dot">●</span>
            </div>
        </div>
        <div class="agent-step-output" id="output-${agentId}">
            <div class="output-label">Agent Output</div>
            <pre id="outputContent-${agentId}"></pre>
        </div>
        <button class="toggle-output-btn hidden" id="toggleBtn-${agentId}" onclick="toggleOutput('${agentId}')">
            Show Output
        </button>
    `;

    container.appendChild(card);
    agentCards[agentId] = card;
    return card;
}

function setAgentStatus(agentId, status, output) {
    const card = agentCards[agentId];
    if (!card) return;

    card.className = "agent-step-card " + status;

    const statusEl = card.querySelector(".agent-step-status");
    const indicator = card.querySelector(".agent-step-indicator");
    const outputDiv = document.getElementById("output-" + agentId);
    const outputContent = document.getElementById("outputContent-" + agentId);
    const toggleBtn = document.getElementById("toggleBtn-" + agentId);

    if (status === "pending") {
        statusEl.textContent = "Waiting...";
        statusEl.className = "agent-step-status";
        indicator.innerHTML = "<span style='color:#64748b;font-size:1.2rem'>●</span>";
    } else if (status === "active") {
        statusEl.textContent = "Processing...";
        statusEl.className = "agent-step-status active-status";
        indicator.innerHTML = '<div class="agent-spinner"></div>';
    } else if (status === "completed") {
        statusEl.textContent = "Completed ✓";
        statusEl.className = "agent-step-status completed-status";
        indicator.innerHTML = '<span class="agent-check">✓</span>';
        if (output) {
            outputContent.textContent = output;
            toggleBtn.classList.remove("hidden");
            toggleBtn.textContent = "Show Output";
        }
    } else if (status === "final") {
        statusEl.textContent = "Generating Final Response...";
        statusEl.className = "agent-step-status active-status";
        indicator.innerHTML = '<div class="agent-spinner"></div>';
    } else if (status === "final_done") {
        statusEl.textContent = "Completed ✓";
        statusEl.className = "agent-step-status completed-status";
        indicator.innerHTML = '<span class="agent-check">✓</span>';
        if (output) {
            outputContent.textContent = output;
            toggleBtn.classList.remove("hidden");
            toggleBtn.textContent = "Show Output";
        }
    }
}

function toggleOutput(agentId) {
    const outputDiv = document.getElementById("output-" + agentId);
    const toggleBtn = document.getElementById("toggleBtn-" + agentId);
    if (outputDiv.classList.contains("visible")) {
        outputDiv.classList.remove("visible");
        toggleBtn.textContent = "Show Output";
    } else {
        outputDiv.classList.add("visible");
        toggleBtn.textContent = "Hide Output";
    }
}

function initAgentSteps() {
    const container = document.getElementById("stepsContainer");
    container.innerHTML = "";
    agentCards = {};

    const agents = [
        { id: "flight_agent", label: "Flight Research Agent", icon: "✈️" },
        { id: "hotel_agent", label: "Hotel Research Agent", icon: "🏨" },
        { id: "itinerary_agent", label: "Itinerary Planning Agent", icon: "📝" },
        { id: "final_agent", label: "Final Response Agent", icon: "🎯" },
    ];

    agents.forEach(a => createAgentCard(a.id, a.label, a.icon));
    document.getElementById("agentSteps").classList.remove("hidden");
}

async function sendMessage() {
    hideError();

    const input = document.getElementById("userInput");
    const message = input.value.trim();

    if (!message) {
        showError("Please enter your travel request first.");
        return;
    }

    setLoading(true);
    initAgentSteps();

    try {
        const response = await fetch("/api/travel/stream", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                message: message,
                thread_id: currentThreadId,
            }),
        });

        if (!response.ok) {
            const errorData = await response.json().catch(() => ({}));
            throw new Error(errorData.error || "Server error: " + response.status);
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split("\n");
            buffer = lines.pop() || "";

            for (const line of lines) {
                if (line.startsWith("data: ")) {
                    try {
                        const data = JSON.parse(line.slice(6));
                        handleSSEEvent(data);
                    } catch (e) {
                        console.warn("Failed to parse SSE data:", line, e);
                    }
                }
            }
        }

        if (buffer.startsWith("data: ")) {
            try {
                const data = JSON.parse(buffer.slice(6));
                handleSSEEvent(data);
            } catch (e) {
                console.warn("Failed to parse final SSE data:", buffer, e);
            }
        }

    } catch (error) {
        showError(error.message);
    } finally {
        setLoading(false);
    }
}

function handleSSEEvent(data) {
    const event = data.event;

    if (event === "agent_result") {
        const agent = data.agent;
        const output = data.output || "";

        if (agent === "final_agent") {
            setAgentStatus("flight_agent", "completed");
            setAgentStatus("hotel_agent", "completed");
            setAgentStatus("itinerary_agent", "completed");
            setAgentStatus("final_agent", "final_done", output);
            showResult(output, data.thread_id);
        } else {
            const agentOrder = AGENT_DISPLAY_ORDER;
            const idx = agentOrder.indexOf(agent);

            agentOrder.forEach((a, i) => {
                if (i < idx) setAgentStatus(a, "completed");
                else if (i === idx) {
                    setAgentStatus(a, "completed", output);
                } else {
                    setAgentStatus(a, "pending");
                }
            });

            const nextIdx = idx + 1;
            if (nextIdx < agentOrder.length && agentOrder[nextIdx] !== "final_agent") {
                setAgentStatus(agentOrder[nextIdx], "active");
            } else if (nextIdx < agentOrder.length) {
                setAgentStatus(agentOrder[nextIdx], "final");
            }
        }

        currentThreadId = data.thread_id;
        localStorage.setItem("travel_thread_id", currentThreadId);
    }

    if (event === "complete") {
        setAgentStatus("flight_agent", "completed");
        setAgentStatus("hotel_agent", "completed");
        setAgentStatus("itinerary_agent", "completed");
        setAgentStatus("final_agent", "completed");
        currentThreadId = data.thread_id;
        localStorage.setItem("travel_thread_id", currentThreadId);
    }
}

function copyResult() {
    const resultBox = document.getElementById("resultBox");
    const text = resultBox.innerText;
    if (!text) return;
    navigator.clipboard.writeText(text)
        .then(() => {
            const copyBtn = document.querySelector(".copy-btn");
            const oldText = copyBtn.textContent;
            copyBtn.textContent = "Copied!";
            setTimeout(() => { copyBtn.textContent = oldText; }, 1400);
        })
        .catch(() => showError("Could not copy result."));
}

function downloadPDF() {
    const pdfContent = document.getElementById("pdfContent");
    if (!latestAnswerMarkdown || !pdfContent) {
        showError("No travel plan available to download.");
        return;
    }
    const downloadBtn = document.querySelector(".download-btn");
    const oldText = downloadBtn.textContent;
    downloadBtn.textContent = "Preparing PDF...";
    downloadBtn.disabled = true;

    const options = {
        margin: 0.5,
        filename: "ai-travel-plan.pdf",
        image: { type: "jpeg", quality: 0.98 },
        html2canvas: { scale: 2, useCORS: true, backgroundColor: "#ffffff" },
        jsPDF: { unit: "in", format: "a4", orientation: "portrait" },
        pagebreak: { mode: ["avoid-all", "css", "legacy"] },
    };

    html2pdf()
        .set(options)
        .from(pdfContent)
        .save()
        .then(() => {
            downloadBtn.textContent = oldText;
            downloadBtn.disabled = false;
        })
        .catch(() => {
            downloadBtn.textContent = oldText;
            downloadBtn.disabled = false;
            showError("Could not download PDF.");
        });
}

document.addEventListener("keydown", function (event) {
    if (event.ctrlKey && event.key === "Enter") {
        sendMessage();
    }
});
