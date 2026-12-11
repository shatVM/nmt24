import * as impPopups from "./components/popups.js";
import * as importConfig from "./dev/config.js";
import * as impHttp from "./http/api-router.js";
import * as impSubject200 from "./convert200.js";

let currentPassingUsers = new Map();
let currentPassingActionInProgress = false;
let currentViewMode = "users";
let lastProgressViewData = null;
let progressRefreshInProgress = false;
const progressRefreshIntervalMs = 3000;

// Ініціалізація сторінки
adminLogin();
initStaticEventListeners();

function parseStartTime(startTime) {
    if (typeof startTime === "number") return startTime;
    if (typeof startTime === "string" && startTime.trim() !== "" && Number.isFinite(Number(startTime))) {
        return Number(startTime);
    }
    return Date.parse(startTime);
}

function formatRemainingTime(deadline) {
    if (!Number.isFinite(deadline)) return "—";

    const totalSeconds = Math.ceil(Math.max(0, deadline - Date.now()) / 1000);
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

function getTestDeadline(startTime, tests, testTimeById) {
    const startedAt = parseStartTime(startTime);
    if (!Number.isFinite(startedAt) || !Array.isArray(tests) || tests.length === 0) return null;

    let totalDurationMs = 0;
    for (const test of tests) {
        const testId = String(test.testId);
        if (!testTimeById.has(testId)) return null;

        const rawTestTime = testTimeById.get(testId);
        const testTimeInMinutes = rawTestTime ? Number(rawTestTime) : 10;
        if (!Number.isFinite(testTimeInMinutes) || testTimeInMinutes < 0) return null;
        totalDurationMs += testTimeInMinutes * 60 * 1000;
    }

    return startedAt + totalDurationMs;
}

function formatStartDate(startTime) {
    const date = new Date(parseStartTime(startTime));
    if (Number.isNaN(date.getTime())) return "—";

    const day = String(date.getDate()).padStart(2, "0");
    const month = String(date.getMonth() + 1).padStart(2, "0");
    return `${day}.${month}.${date.getFullYear()}`;
}

function formatStartClock(startTime) {
    const date = new Date(parseStartTime(startTime));
    if (Number.isNaN(date.getTime())) return "—";

    const hours = String(date.getHours()).padStart(2, "0");
    const minutes = String(date.getMinutes()).padStart(2, "0");
    return `${hours}:${minutes}`;
}

function createUserTestTimeHTML(startTime, tests, testTimeById) {
    const deadline = getTestDeadline(startTime, tests, testTimeById);
    const remainingTimeHTML = deadline === null
        ? `<span title="Час до завершення">⏱ —</span>`
        : `<span class="admin-page__time-remaining" data-deadline="${deadline}" title="Час до завершення">⏱ ${formatRemainingTime(deadline)}</span>`;

    return `
      <span title="Дата початку тесту">📅 ${formatStartDate(startTime)}</span>
      <span title="Час початку тесту">🕒 ${formatStartClock(startTime)}</span>
      ${remainingTimeHTML}
    `;
}

/**
 * Перевіряє, чи авторизований користувач як адміністратор.
 */
async function adminLogin() {
    const loginForm = document.querySelector(".admin-page__login");
    if (!loginForm) return;

    try {
        const authResponse = await impHttp.isAuth();
        if (authResponse.status === 200 && hasAdminAccess()) {
            loginForm.remove();
            await adminPage();
            initRefreshing(); // Запускаємо оновлення тільки після успішного входу
        } else if (authResponse.status !== 200) {
            setupLoginForm(loginForm);
        } else {
            redirectToHome("У вас немає прав адміністратора");
        }
    } catch (error) {
        console.error("Помилка автентифікації:", error);
        setupLoginForm(loginForm);
    }
}

/**
 * Перевіряє, чи має користувач права адміністратора або вчителя.
 * @returns {boolean} - true, якщо користувач має відповідні права.
 */
function hasAdminAccess() {
    return ["ADMIN", "TEACHER"].some(role => window?.userInfo?.roles?.includes(role));
}

/**
 * Перенаправляє на головну сторінку з повідомленням.
 * @param {string} message - Повідомлення для відображення.
 */
function redirectToHome(message) {
    location.href = importConfig.client_url;
    alert(message);
}

/**
 * Налаштовує обробник подій для форми входу.
 * @param {HTMLElement} loginForm - Елемент форми входу.
 */
function setupLoginForm(loginForm) {
    const button = loginForm.querySelector(".admin-page__login-submit");
    button.addEventListener("click", async (e) => {
        e.preventDefault();
        const email = document.querySelector(".admin-page-email").value;
        const password = document.querySelector(".admin-page-password").value;
        try {
            const loginResponse = await impHttp.login(email, password);
            if (loginResponse.status === 200) {
                loginForm.remove();
                await adminPage();
                initRefreshing();
            }
        } catch (error) {
            console.error("Помилка входу:", error);
            alert("Неправильний логін або пароль.");
        }
    });
}

/**
 * Основна функція для сторінки адміністратора.
 */
async function adminPage() {
    await appendData();
    initTimer();
}

/**
 * Отримує та відображає дані про користувачів, які проходять тести (оптимізовано).
 */
async function appendData() {
    try {
        const { data: users } = await impHttp.getAllCurrentPassingUsers();
        const usersContainer = document.querySelector(".admin-page__users");
        currentPassingUsers = new Map(users.map(user => [String(user.email), user]));
        
        if (users.length === 0) {
            lastProgressViewData = { users: [], testsInfo: [], correctAnswersMap: new Map(), testTimeById: new Map() };
            if (currentViewMode === "subjects") {
                usersContainer.innerHTML = "<h4>Зараз немає користувачів, які проходять тести</h4>";
            } else {
                usersContainer.innerHTML = "<h4>Зараз немає користувачів, які проходять тести</h4>";
            }
            updateH2Count();
            return;
        }

        const testIds = [...new Set(users.flatMap(user => user.tests.map(test => test.testId)))];
        const testsInfo = await getTestsInformation(testIds);
        const testTimeById = new Map(testsInfo.map(test => [String(test.testId), test.testTime]));
        
        const correctAnswersMap = new Map();
        testsInfo.forEach(test => {
            const testId = test.testId ?? test.id ?? test._id;
            if (testId !== undefined && testId !== null) {
                let questions = [];
                try {
                    questions = typeof test.questions === "string"
                        ? JSON.parse(test.questions || "[]")
                        : (test.questions || []);
                } catch (error) {
                    console.error(`Не вдалося прочитати питання тесту ${testId}:`, error);
                }
                const answers = questions.map(question => question.correctAnswers);
                correctAnswersMap.set(testId, answers);
                correctAnswersMap.set(String(testId), answers);
            }
        });
        lastProgressViewData = { users, testsInfo, correctAnswersMap, testTimeById };

        if (currentViewMode === "subjects") {
            renderSubjectView(usersContainer, users, testsInfo, correctAnswersMap);
            updateH2Count();
            updateSelectAllButtonState();
            return;
        }

        if (!usersContainer.querySelector(".admin-page__users-user")) {
            usersContainer.innerHTML = "";
        }

        const userEmailsOnPage = new Set([...usersContainer.querySelectorAll(".admin-page__users-user")].map(el => el.dataset.userEmail));
        const incomingUserEmails = new Set(users.map(u => u.email));

        // Видалення користувачів, яких більше немає в списку
        for (const email of userEmailsOnPage) {
            if (!incomingUserEmails.has(email)) {
                usersContainer.querySelector(`[data-user-email="${email}"]`)?.remove();
            }
        }

        // Оновлення та додавання користувачів
        users.sort((a, b) => a.name.localeCompare(b.name, 'uk'));

        for (const user of users) {
            const existingUserBlock = usersContainer.querySelector(`[data-user-email="${user.email}"]`);

            if (existingUserBlock) {
                // Оновлюємо існуючий блок, щоб не втрачати стан (наприклад, чи згорнутий він)
                const timeElement = existingUserBlock.querySelector('.admin-page__user-test-time');
                if (timeElement) timeElement.innerHTML = createUserTestTimeHTML(user.testStartTime, user.tests, testTimeById);
                
                const summaryContainer = existingUserBlock.querySelector('.user-progress-summary');
                if (summaryContainer) summaryContainer.innerHTML = createProgressSummaryItemsHTML(user.tests, correctAnswersMap);

                const testsContainer = existingUserBlock.querySelector('.admin-page__user-tests-container');
                if(testsContainer) testsContainer.innerHTML = createAllTestBlocksHTML(user.tests, correctAnswersMap);

            } else {
                // Додаємо нового користувача
                const userBlockHTML = createUserBlockHTML(user, correctAnswersMap, testTimeById);
                usersContainer.insertAdjacentHTML('beforeend', userBlockHTML);
            }
        }

        if (usersContainer.querySelector('h4')) {
            usersContainer.querySelector('h4').remove();
        }

    } catch (error) {
        console.error("Помилка при оновленні даних:", error);
    } finally {
        updateH2Count();
        updateSelectAllButtonState();
    }
}

/**
 * Створює HTML-рядок з коротким оглядом прогресу тестів.
 * @param {Array} tests - Масив тестів користувача.
 * @param {Map} correctAnswersMap - Map з правильними відповідями.
 * @returns {string} - HTML-рядок.
 */
function createProgressSummaryItemsHTML(tests, correctAnswersMap) {
    return tests.map(test => {
        const correctAnswersForTest = correctAnswersMap.get(test.testId) || [];
        const totalQuestions = test.answers.length;
        const submittedCount = test.answers.filter(a => a.submitted).length;
        const shortTestName = test.name.split(' ').slice(2).join(' ');

        const progressText = `
            <span class="test-summary__progress">
                <span class="test-summary__test-name">${shortTestName}</span>
                <span>(${submittedCount}/${totalQuestions})</span>
            </span>
        `;

        if (totalQuestions === 0) {
            return `<span class="test-summary">${progressText}</span>`;
        }

        if (submittedCount === 0) {
            return `<span class="test-summary">${progressText}</span>`;
        }

        let correctCount = 0;
        test.answers.forEach((answer, index) => {
            if (answer.submitted) {
                const correctAnswerArr = correctAnswersForTest[index] || [];
                const isCorrect = answer.answer.every((item, idx) => item === correctAnswerArr[idx]);
                if (isCorrect) {
                    correctCount++;
                }
            }
        });

        const percentage = Math.round((correctCount / submittedCount) * 100);
        
        const red = 255 - (percentage * 2.55);
        const green = percentage * 2.55;
        const backgroundColor = `rgba(${red}, ${green}, 0, 0.3)`;

        const percentageSpan = `<span class="result-span" style="margin-left: 10px; background-color: ${backgroundColor}; color: black; padding: 2px 5px; border-radius: 3px;">${percentage}%</span>`;

        return `<span class="test-summary">${progressText} ${percentageSpan}</span>`;
    }).join('');
}

/**
 * Створює HTML-рядок для блоку одного користувача.
 * @param {Object} user - Об'єкт користувача.
 * @param {Map} correctAnswersMap - Map з правильними відповідями.
 * @returns {string} - HTML-рядок.
 */
function createUserBlockHTML(user, correctAnswersMap, testTimeById) {
    const progressSummaryHTML = createProgressSummaryItemsHTML(user.tests, correctAnswersMap);
    const userId = user.id || user.userId || user._id || "";
    const userName = user.name || "";
    const userLink = userId
        ? `<a class="admin-user-link" href="adminPageUsers.html?userId=${encodeURIComponent(userId)}">${userName}</a>`
        : userName;
    return `
    <div class="admin-page__users-user profile-details" data-user-email="${user.email}">
      <div class="admin-page__users-info">
        <div class="result-item__name_block profile-details__identity">
          <input type='checkbox' class='delete-check-box test-check-box'>
          <h2 class="result-item__name profile-info__name">${userLink}</h2>
        </div>
        <div class="user-progress-summary">${progressSummaryHTML}</div>
        <div class="admin-page__user-test-time test-summary">${createUserTestTimeHTML(user.testStartTime, user.tests, testTimeById)}</div>
        <div class="admin-page__user-actions">
          
          <button class="admin-page__delete result-item__name_btn_remove icon-action-button" type="button" aria-label="Видалити користувача" title="Видалити користувача" data-user-name="${user.name}"><img src="img/trash.svg" alt=""></button>
          <button class="admin-page__btn_finish result-item__name_btn_finish icon-action-button" type="button" aria-label="Завершити тестування" title="Завершити тестування" data-user-name="${user.name}"><img src="img/finish.svg" alt=""></button>
        </div>
      </div>
      <div class="admin-page__user-tests-container" style="display: none;">
        ${createAllTestBlocksHTML(user.tests, correctAnswersMap)}
      </div>
    </div>`;
}

/**
 * Створює HTML-рядки для всіх тестів одного користувача.
 * @param {Array} tests - Масив тестів користувача.
 * @param {Map} correctAnswersMap - Map з правильними відповідями.
 * @returns {string} - HTML-рядок.
 */
function createAllTestBlocksHTML(tests, correctAnswersMap) {
    return tests.map(test => {
        const correctAnswers = correctAnswersMap.get(test.testId) || [];
        
        let submittedCount = 0;
        let correctCount = 0;

        const progressItemsHTML = test.answers.map((answer, index) => {
            const correctAnswerArr = correctAnswers[index] || [];
            let isCorrect = false;
            if (answer.submitted) {
                submittedCount++;
                isCorrect = answer.answer.every((item, idx) => item === correctAnswerArr[idx]);
                if (isCorrect) {
                    correctCount++;
                }
            }
            const itemClass = `admin-page__user-current-test-progress-item ${answer.submitted ? "passed" : ""} ${answer.submitted && !isCorrect ? "answer_wrong-with-bg" : ""}`;
            return `<div class="${itemClass}">${answer.question + 1}</div>`;
        }).join('');

        let percentageSpan = '';
        if (submittedCount > 0) {
            const percentage = Math.round((correctCount / submittedCount) * 100);
            const red = 255 - (percentage * 2.55);
            const green = percentage * 2.55;
            const backgroundColor = `rgba(${red}, ${green}, 0, 0.3)`;
            percentageSpan = `<span class="result-span" style="margin-left: 10px; background-color: ${backgroundColor}; color: black; padding: 2px 5px; border-radius: 3px;">${percentage}%</span>`;
        }

        return `
        <div class="admin-page__users-test">
          <h3>${test.name}${percentageSpan}</h3>
          <div class="admin-page__user-current-test-progress" data-test-id="${test.testId}">
            ${progressItemsHTML}
          </div>
        </div>`;
    }).join('');
}

function getSubjectName(subjectCode) {
    const names = {
        0: "Історія України",
        1: "Математика",
        2: "Українська мова",
        3: "Англійська мова",
        4: "Фізика",
        5: "Хімія",
        6: "Біологія",
        7: "Географія",
        8: "Інформатика",
        9: "Українська література",
    };
    if (subjectCode !== undefined && subjectCode !== null && String(subjectCode).trim() !== "") {
        const rawName = String(subjectCode).trim();
        if (names[rawName] || names[Number(rawName)]) {
            return names[rawName] || names[Number(rawName)];
        }
        if (Object.values(names).some(name => rawName.toLowerCase().includes(name.toLowerCase()))) {
            return rawName;
        }
    }
    return "Інший предмет";
}

function getCorrectAnswers(correctAnswersMap, testId) {
    return correctAnswersMap.get(testId)
        || correctAnswersMap.get(String(testId))
        || correctAnswersMap.get(Number(testId))
        || [];
}

function calculateLiveScores(correctCount, totalCount, subjectCode) {
    const subjectName = impSubject200.subjects200?.[Number(subjectCode)];
    const nmtTable = subjectName ? impSubject200[subjectName] : null;
    const nmt200 = nmtTable?.[correctCount] || null;

    let mark = null;
    if (nmt200) {
        for (const threshold in impSubject200.mark12) {
            if (nmt200 < Number(threshold)) {
                mark = impSubject200.mark12[threshold] - 1;
                break;
            }
        }
        if (mark === null) mark = 12;
    } else if (totalCount > 0) {
        mark = Math.max(1, Math.min(12, Math.round(correctCount / totalCount * 12)));
    }

    return {
        nmt: nmt200 ?? "—",
        mark: mark ?? "—",
    };
}

function getQuestionDisplayText(question) {
    if (!question) return "";
    const questionText = question.body ?? question.text ?? question.question ?? question.title ?? question.name ?? "";
    if (Array.isArray(questionText)) {
        return questionText
            .map(item => typeof item === "string" ? item : item?.text ?? item?.body ?? "")
            .filter(Boolean)
            .join(" ");
    }
    if (typeof questionText !== "string") {
        if (typeof questionText === "object") {
            return getQuestionDisplayText(questionText);
        }
        return String(questionText);
    }
    return questionText;
}

function preloadQuestionImages(questionHtml) {
    if (!questionHtml || typeof questionHtml !== "string") return;
    const temporaryElement = document.createElement("div");
    temporaryElement.innerHTML = questionHtml;
    temporaryElement.querySelectorAll("img").forEach(image => {
        if (!image.src) return;
        const preloadImage = new Image();
        preloadImage.src = image.src;
    });
}

function createQuestionTooltip() {
    let tooltip = document.querySelector(".admin-page__question-tooltip");
    if (!tooltip) {
        tooltip = document.createElement("div");
        tooltip.className = "admin-page__question-tooltip";
        tooltip.setAttribute("role", "tooltip");
        document.body.appendChild(tooltip);
    }
    return tooltip;
}

function positionQuestionTooltip(tooltip, event) {
    const header = event.target.closest(".admin-page__subject-question-header");
    const subjectTest = header?.closest(".admin-page__subject-test");
    const table = subjectTest?.querySelector(".admin-page__subject-table");
    const tableRect = table?.getBoundingClientRect();
    if (!tableRect) return;

    const edgeMargin = 50;
    const firstHeader = table?.querySelector("thead th:first-child");
    const nameColumnWidth = firstHeader?.getBoundingClientRect().width || 340;
    const left = tableRect.left + nameColumnWidth + edgeMargin;
    const top = tableRect.top + edgeMargin;
    const width = Math.max(0, tableRect.width - nameColumnWidth - edgeMargin * 2);
    const height = Math.max(0, tableRect.height - edgeMargin * 2);

    tooltip.style.left = `${Math.round(left)}px`;
    tooltip.style.top = `${Math.round(top)}px`;
    tooltip.style.width = `${Math.round(width)}px`;
    tooltip.style.maxWidth = `${Math.round(width)}px`;
    tooltip.style.height = `${Math.round(height)}px`;
    tooltip.style.maxHeight = `${Math.round(height)}px`;
}

function showQuestionTooltip(header, event) {
    const tooltip = createQuestionTooltip();
    const correctCount = header.dataset.correctCount || "0";
    const totalCount = header.dataset.totalCount || "0";
    const questionText = header.dataset.questionText || "Текст питання відсутній";
    const percentage = Number(totalCount) > 0
        ? Math.round(Number(correctCount) / Number(totalCount) * 100)
        : 0;

    tooltip.innerHTML = `
        <div class="admin-page__question-tooltip-stats">
            <span>${escapeHtml(correctCount)} з ${escapeHtml(totalCount)}</span>
            <b>${percentage}%</b>
        </div>
        <div class="admin-page__question-tooltip-body">${questionText}</div>
    `;
    tooltip.classList.add("is-visible");
    positionQuestionTooltip(tooltip, event);
}

function hideQuestionTooltip() {
    document.querySelector(".admin-page__question-tooltip")?.classList.remove("is-visible");
}

function renderSubjectView(usersContainer, users, testsInfo, correctAnswersMap) {
    const testInfoById = new Map();
    for (const testInfo of testsInfo) {
        const testId = testInfo.testId ?? testInfo.id ?? testInfo._id;
        if (testId !== undefined && testId !== null) {
            testInfoById.set(String(testId), testInfo);
        }
    }
    const subjectGroups = new Map();

    for (const user of users) {
        for (const test of user.tests || []) {
            const testId = String(test.testId ?? test.id ?? test._id ?? "");
            const testInfo = testInfoById.get(testId);
            const subjectCode = testInfo?.subject ?? testInfo?.subjectId ?? test.subject ?? test.subjectId;
            let subjectName = getSubjectName(subjectCode);
            if (subjectName === "Інший предмет") {
                const testName = String(testInfo?.name || test.name || "");
                const knownSubject = Object.values({
                    0: "Історія України",
                    1: "Математика",
                    2: "Українська мова",
                    3: "Англійська мова",
                    4: "Фізика",
                    5: "Хімія",
                    6: "Біологія",
                    7: "Географія",
                    8: "Інформатика",
                    9: "Українська література",
                }).find(name => testName.toLowerCase().includes(name.toLowerCase()));
                if (knownSubject) subjectName = knownSubject;
            }

            if (!subjectGroups.has(subjectName)) {
                subjectGroups.set(subjectName, new Map());
            }
            const testGroup = subjectGroups.get(subjectName);
            if (!testGroup.has(testId)) {
                testGroup.set(testId, { test, testInfo, users: [] });
            }
            testGroup.get(testId).users.push({ user, test });
        }
    }

    if (subjectGroups.size === 0) {
        usersContainer.innerHTML = "<h4>Немає активних тестів для відображення</h4>";
        return;
    }

    const subjectHTML = [...subjectGroups.entries()]
        .sort(([a], [b]) => a.localeCompare(b, "uk"))
        .map(([subjectName, testGroups]) => {
            const testHTML = [...testGroups.values()]
                .sort((a, b) => String(a.test.name || "").localeCompare(String(b.test.name || ""), "uk"))
                .map(({ test, testInfo, users: testUsers }) => {
                    let questionCount = (test.answers || []).length;
                    let testQuestions = [];
                    if (testInfo?.questions) {
                        testQuestions = testInfo.questions;
                        if (typeof testQuestions === "string") {
                            try {
                                testQuestions = JSON.parse(testQuestions || "[]");
                            } catch (error) {
                                testQuestions = [];
                            }
                        }
                        if (Array.isArray(testQuestions) && testQuestions.length > questionCount) {
                            questionCount = testQuestions.length;
                        }
                    }
                    const questionNumbers = Array.from({ length: questionCount }, (_, index) => index + 1);

                    const headerCells = questionNumbers
                        .map(number => {
                            let submittedCount = 0;
                            let correctCount = 0;

                            testUsers.forEach(({ test: userTest }) => {
                                const answer = (userTest.answers || []).find((item, index) => {
                                    const answerNumber = Number.isFinite(item.question) ? item.question + 1 : index + 1;
                                    return answerNumber === number;
                                });
                                if (!answer?.submitted) return;

                                submittedCount++;
                                const answerIndex = Number.isFinite(answer.question)
                                    ? answer.question
                                    : (userTest.answers || []).findIndex(item => item === answer);
                                const correctAnswerArr = getCorrectAnswers(correctAnswersMap, userTest.testId)[answerIndex] || [];
                                const isCorrect = Array.isArray(answer.answer)
                                    && Array.isArray(correctAnswerArr)
                                    && answer.answer.length === correctAnswerArr.length
                                    && answer.answer.every((item, idx) => item === correctAnswerArr[idx]);
                                if (isCorrect) correctCount++;
                            });

                            const percentage = testUsers.length ? Math.round(correctCount / testUsers.length * 100) : 0;
                            const red = Math.round(255 - percentage * 2.55);
                            const green = Math.round(percentage * 2.55);
                            const backgroundColor = testUsers.length
                                ? `rgba(${red}, ${green}, 0, 0.38)`
                                : "rgba(206, 212, 218, 0.55)";
                            const questionText = getQuestionDisplayText(testQuestions[number - 1]);
                            preloadQuestionImages(questionText);
                            return `<th scope="col" class="admin-page__subject-question-header" style="background-color: ${backgroundColor}" data-correct-count="${correctCount}" data-total-count="${testUsers.length}" data-question-text="${escapeHtml(questionText)}">${number}</th>`;
                        })
                        .join("");

                    const rows = testUsers
                        .sort((a, b) => String(a.user.name || "").localeCompare(String(b.user.name || ""), "uk"))
                        .map(({ user, test: userTest }) => {
                            const answersByNumber = new Map((userTest.answers || []).map((answer, index) => [
                                Number.isFinite(answer.question) ? answer.question + 1 : index + 1,
                                answer,
                            ]));
                            const correctAnswers = getCorrectAnswers(correctAnswersMap, userTest.testId);

                            const answerCells = questionNumbers.map(number => {
                                const answer = answersByNumber.get(number);
                                const currentAnswerIndex = (userTest.answers || []).findIndex(item => item.submitted === false);
                                const currentAnswer = (userTest.answers || [])[currentAnswerIndex];
                                const currentQuestionNumber = currentAnswer
                                    ? (Number.isFinite(currentAnswer.question) ? currentAnswer.question + 1 : currentAnswerIndex + 1)
                                    : null;
                                const isCurrentQuestion = currentQuestionNumber === number;
                                if (!answer) {
                                    const emptyCellClass = `admin-page__subject-answer-cell${isCurrentQuestion ? " is-current-question" : ""}`;
                                    return `<td class="${emptyCellClass}"><span class="admin-page__subject-progress-item"></span></td>`;
                                }

                                const answerIndex = Number.isFinite(answer.question)
                                    ? answer.question
                                    : (userTest.answers || []).findIndex(item => item === answer);
                                const correctAnswerArr = correctAnswers[answerIndex] || [];
                                const isCorrect = answer.submitted
                                    && Array.isArray(answer.answer)
                                    && Array.isArray(correctAnswerArr)
                                    && answer.answer.length === correctAnswerArr.length
                                    && answer.answer.every((item, idx) => item === correctAnswerArr[idx]);
                                const itemClass = `admin-page__subject-progress-item ${answer.submitted ? "passed" : ""} ${answer.submitted && !isCorrect ? "answer_wrong-with-bg" : ""}`;
                                const cellClass = `admin-page__subject-answer-cell ${answer.submitted ? "passed" : ""} ${answer.submitted && !isCorrect ? "answer_wrong-with-bg" : ""}${isCurrentQuestion ? " is-current-question" : ""}`;

                                return `<td class="${cellClass}"><span class="${itemClass}" title="${answer.submitted ? (isCorrect ? "Правильна відповідь" : "Неправильна відповідь") : "Ще не відповіли"}">${number}</span></td>`;
                            }).join("");

                            let submittedCount = 0;
                            let correctCount = 0;
                            (userTest.answers || []).forEach((answer, index) => {
                                if (!answer.submitted) return;
                                submittedCount++;
                                const correctAnswerArr = getCorrectAnswers(correctAnswersMap, userTest.testId)[
                                    Number.isFinite(answer.question) ? answer.question : index
                                ] || [];
                                const isCorrect = Array.isArray(answer.answer)
                                    && Array.isArray(correctAnswerArr)
                                    && answer.answer.length === correctAnswerArr.length
                                    && answer.answer.every((item, idx) => item === correctAnswerArr[idx]);
                                if (isCorrect) correctCount++;
                            });
                            const percentage = submittedCount ? Math.round(correctCount / submittedCount * 100) : 0;
                            const badgeClass = submittedCount
                                ? (percentage >= 50 ? "is-good" : "is-bad")
                                : "is-empty";
                            const fullName = String(user.name || user.email).trim();
                            const nameParts = fullName.split(/\s+/).filter(Boolean);
                            const shortName = nameParts.length > 1
                                ? `${nameParts[0]} ${nameParts[1]}`
                                : fullName;
                            const liveScores = calculateLiveScores(correctCount, questionCount, testInfo?.subject ?? testInfo?.subjectId ?? test.subject ?? test.subjectId);

                            return `
                              <tr>
                                <th scope="row">
                                  <span class="admin-page__subject-user-name" title="${escapeHtml(fullName)}">${escapeHtml(shortName)}</span>
                                  <span class="admin-page__subject-percent ${badgeClass}" title="${correctCount} правильно з ${submittedCount}">${percentage}%</span>
                                  <span class="admin-page__subject-nmt-badge" title="Бал НМТ">${escapeHtml(liveScores.nmt)}</span>
                                  <span class="admin-page__subject-mark-badge" title="Оцінка">${escapeHtml(liveScores.mark)}</span>
                                </th>
                                ${answerCells}
                              </tr>`;
                        }).join("");

                    return `
                      <section class="admin-page__subject-test">
                        <h3>${escapeHtml(test.name || "Тест")}</h3>
                        <div class="admin-page__subject-table-wrapper">
                          <table class="admin-page__subject-table">
                            <thead>
                              <tr>
                                <th scope="col">ПІБ</th>
                                ${headerCells}
                              </tr>
                            </thead>
                            <tbody>${rows}</tbody>
                          </table>
                        </div>
                      </section>`;
                }).join("");

            return `
              <section class="admin-page__subject-section profile-details">
                <h2 class="admin-page__subject-toggle" role="button" tabindex="0" aria-expanded="true">${escapeHtml(subjectName)}</h2>
                <div class="admin-page__subject-content">${testHTML}</div>
              </section>`;
        }).join("");

    usersContainer.innerHTML = `<div class="admin-page__subjects">${subjectHTML}</div>`;
}

/**
 * Отримує інформацію про тести з бази даних.
 * @param {Array} testIds - Масив ID тестів.
 * @returns {Promise<Array>} - Масив з даними тестів.
 */
async function getTestsInformation(testIds) {
    if (testIds.length === 0) return [];
    try {
        const response = await impHttp.getAllTestsFromDB(testIds);
        if (response.status !== 200) {
            throw new Error(`Помилка отримання даних: ${response.data.message}`);
        }
        return response.data;
    } catch (error) {
        console.error(error);
        alert(error.message);
        return [];
    }
}

/**
 * Ініціалізує статичні обробники подій (делегування).
 */
function initStaticEventListeners() {
    const usersContainer = document.querySelector(".admin-page__users");

    usersContainer.addEventListener("mouseover", event => {
        const header = event.target.closest(".admin-page__subject-question-header");
        if (header) showQuestionTooltip(header, event);
    });

    usersContainer.addEventListener("mousemove", event => {
        const header = event.target.closest(".admin-page__subject-question-header");
        const tooltip = document.querySelector(".admin-page__question-tooltip");
        if (header && tooltip?.classList.contains("is-visible")) {
            positionQuestionTooltip(tooltip, event);
        }
    });

    usersContainer.addEventListener("mouseout", event => {
        const header = event.target.closest(".admin-page__subject-question-header");
        if (header && !header.contains(event.relatedTarget)) {
            hideQuestionTooltip();
        }
    });

    usersContainer.addEventListener("click", event => {
        const toggle = event.target.closest(".admin-page__subject-toggle");
        if (!toggle) return;
        const section = toggle.closest(".admin-page__subject-section");
        const content = section?.querySelector(".admin-page__subject-content");
        if (!content) return;
        const isCollapsed = section.classList.toggle("is-collapsed");
        content.hidden = isCollapsed;
        toggle.setAttribute("aria-expanded", String(!isCollapsed));
    });

    usersContainer.addEventListener("keydown", event => {
        if (!event.target.matches(".admin-page__subject-toggle")) return;
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        event.target.click();
    });

    document.querySelectorAll(".admin-page__view-button").forEach(button => {
        button.addEventListener("click", () => {
            currentViewMode = button.dataset.view === "subjects" ? "subjects" : "users";
            document.querySelectorAll(".admin-page__view-button").forEach(viewButton => {
                const isActive = viewButton === button;
                viewButton.classList.toggle("is-active", isActive);
                viewButton.setAttribute("aria-pressed", String(isActive));
            });
            adminPage();
        });
    });

    usersContainer.addEventListener("click", async (event) => {
        const target = event.target;

        // Toggle user test details visibility
        const infoBlock = target.closest('.admin-page__users-info');
        if (infoBlock && !target.closest('button, input, a')) {
            const userBlock = infoBlock.closest('.admin-page__users-user');
            const testsContainer = userBlock?.querySelector('.admin-page__user-tests-container');
            if (testsContainer) {
                const isHidden = testsContainer.style.display === 'none' || testsContainer.style.display === '';
                testsContainer.style.display = isHidden ? 'flex' : 'none';
            }
        }

        // Кнопка видалення
        const removeButton = target.closest(".result-item__name_btn_remove");
        if (removeButton) {
            const userEmail = removeButton.closest('.admin-page__users-user')?.dataset.userEmail;
            const user = currentPassingUsers.get(String(userEmail));
            if (user) confirmDeleteUsers([user]);
        }

        const finishButton = target.closest(".result-item__name_btn_finish");
        if (finishButton) {
            const userEmail = finishButton.closest(".admin-page__users-user")?.dataset.userEmail;
            const user = currentPassingUsers.get(String(userEmail));
            if (user) confirmFinishUsers([user]);
        }
    });

    const selectAllButton = document.querySelector(".selectAll");
    selectAllButton.addEventListener("click", () => {
        const checkboxes = [...usersContainer.querySelectorAll(".delete-check-box.test-check-box")];
        const shouldSelectAll = checkboxes.some(checkbox => !checkbox.checked);
        checkboxes.forEach(checkbox => {
            checkbox.checked = shouldSelectAll;
        });
        updateSelectAllButtonState();
    });

    usersContainer.addEventListener("change", (event) => {
        if (event.target.matches(".delete-check-box.test-check-box")) {
            updateSelectAllButtonState();
        }
    });

    const deleteSelectedButton = document.querySelector(".delete-current-passing-users");
    deleteSelectedButton.addEventListener("click", () => {
        confirmDeleteUsers(getSelectedUsers());
    });

    const finishSelectedButton = document.querySelector(".admin-page__finish-test");
    finishSelectedButton.addEventListener("click", () => {
        confirmFinishUsers(getSelectedUsers());
    });

    const collapseAllButton = document.querySelector(".admin-page__collapse-all-button");
    collapseAllButton.addEventListener("click", () => {
        const allTestsContainers = document.querySelectorAll('.admin-page__user-tests-container');
        // If any container is not hidden, we will collapse all. Otherwise, we expand all.
        const shouldCollapse = [...allTestsContainers].some(container => container.style.display !== 'none');
        
        const newDisplay = shouldCollapse ? 'none' : 'flex';
        const buttonText = shouldCollapse ? 'Розгорнути всіх' : 'Згорнути всіх';

        allTestsContainers.forEach(container => {
            container.style.display = newDisplay;
        });

        collapseAllButton.textContent = buttonText;
    });

    updateSelectAllButtonState();
}

function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
    })[character]);
}

function openActionConfirmation(message, onConfirm) {
    if (currentPassingActionInProgress) return;

    const popupObj = impPopups.yesNoPopup(message);
    document.querySelector("main").appendChild(popupObj.popup);
    popupObj.yesButton.addEventListener("click", async event => {
        event.preventDefault();
        popupObj.popup.remove();
        await onConfirm();
    });
    popupObj.noButton.addEventListener("click", event => {
        event.preventDefault();
        popupObj.popup.remove();
    });
}

async function runCurrentPassingAction(action) {
    if (currentPassingActionInProgress) return;
    currentPassingActionInProgress = true;
    updateSelectAllButtonState();
    try {
        await action();
    } finally {
        currentPassingActionInProgress = false;
        updateSelectAllButtonState();
    }
}

function confirmDeleteUsers(users) {
    if (!users.length || currentPassingActionInProgress) return;
    const names = users.map(user => `<li>${escapeHtml(user.name || user.email)}</li>`).join("");
    const message = users.length === 1
        ? `Видалити активне проходження користувача?<ul>${names}</ul>`
        : `Видалити активні проходження для ${users.length} користувачів?<ul>${names}</ul>`;

    openActionConfirmation(message, async () => {
        await runCurrentPassingAction(async () => {
            const failedUsers = [];
            let deletedCount = 0;

            for (const user of users) {
                try {
                    const response = await impHttp.removeCurrentPassingUserByEmail(user.email);
                    if (response?.status !== 200) {
                        const reason = response?.data?.message || `HTTP ${response?.status ?? "невідома помилка"}`;
                        throw new Error(reason);
                    }
                    deletedCount++;
                    currentPassingUsers.delete(String(user.email));
                } catch (error) {
                    console.error(`Не вдалося видалити активне проходження ${user.email}:`, error);
                    failedUsers.push(`${user.name || user.email}: ${error.message}`);
                }
            }

            await appendData();
            if (failedUsers.length) {
                alert(`Видалено: ${deletedCount} з ${users.length}.\nНе вдалося видалити:\n${failedUsers.join("\n")}`);
            } else {
                alert(`Видалено активних проходжень: ${deletedCount}.`);
            }
        });
    });
}

function createFinishPayload(user) {
    const clientId = user.id || user.userId || user._id;
    if (!user.email || !clientId || !Array.isArray(user.tests) || user.tests.length === 0) {
        throw new Error(`Для ${user.name || user.email || "користувача"} бракує даних для завершення тесту.`);
    }

    const answers = user.tests.map(test => {
        if (test.testId == null || !Array.isArray(test.answers)) {
            throw new Error(`Некоректні збережені відповіді у тесті ${test.name || test.testId || ""}.`);
        }
        return {
            testId: test.testId,
            answers: JSON.stringify(test.answers),
        };
    });

    return {
        email: user.email,
        name: user.name || "Невідомий користувач",
        clientId,
        answers,
    };
}

function confirmFinishUsers(users) {
    if (!users.length || currentPassingActionInProgress) return;

    let finishPayloads;
    try {
        finishPayloads = users.map(createFinishPayload);
    } catch (error) {
        alert(error.message);
        return;
    }

    const names = finishPayloads.map(user => `<li>${escapeHtml(user.name)}</li>`).join("");
    const message = `Завершити тестування та надіслати збережені відповіді на перевірку для ${users.length} користувачів?<ul>${names}</ul>`;
    openActionConfirmation(message, async () => {
        await runCurrentPassingAction(async () => {
            let finishedCount = 0;
            const failedUsers = [];

            for (const user of finishPayloads) {
                try {
                    const removeResponse = await impHttp.removeCurrentPassingUserByEmail(user.email);
                    if (removeResponse?.status !== 200) {
                        const reason = removeResponse?.data?.message || `HTTP ${removeResponse?.status ?? "невідома помилка"}`;
                        throw new Error(`Не вдалося зняти активне проходження: ${reason}`);
                    }
                    currentPassingUsers.delete(String(user.email));

                    const finishResponse = await impHttp.finishTest(user.answers, user.name, user.clientId);
                    if (finishResponse?.status !== 200) {
                        const reason = finishResponse?.data?.message || `HTTP ${finishResponse?.status ?? "невідома помилка"}`;
                        throw new Error(`Активне проходження видалено, але відповіді не перевірено: ${reason}`);
                    }
                    finishedCount++;
                } catch (error) {
                    console.error(`Не вдалося завершити тестування ${user.email}:`, error);
                    failedUsers.push(`${user.name}: ${error.message}`);
                }
            }

            await appendData();
            if (failedUsers.length) {
                alert(`Успішно завершено: ${finishedCount} з ${users.length}.\nПроблеми:\n${failedUsers.join("\n")}`);
            } else {
                alert(`Тестування завершено для користувачів: ${finishedCount}.`);
            }
        });
    });
}

function updateRemainingTimers() {
    document.querySelectorAll(".admin-page__time-remaining").forEach(timerElement => {
        const deadline = Number(timerElement.dataset.deadline);
        timerElement.textContent = `⏱ ${formatRemainingTime(deadline)}`;
    });
}

/**
 * Ініціалізує таймер на сторінці.
 */
function initTimer() {
    const timerButton = document.querySelector(".admin-page__timer-button");
    if (!timerButton || timerButton.dataset.initialized) return;

    let timer = progressRefreshIntervalMs / 1000;
    timerButton.textContent = timer;
    timerButton.dataset.initialized = "true";

    setInterval(() => {
        updateRemainingTimers();
        timerButton.textContent = timer;
        timer = (timer > 0) ? timer - 1 : progressRefreshIntervalMs / 1000;
    }, 1000);
}

/**
 * Оновлює лічильник користувачів, які проходять тестування.
 */
function updateH2Count() {
    const h2Count = currentPassingUsers.size;
    document.querySelector(".admin-page__count-button").textContent = "Тестуються: " + h2Count;
}

function updateSelectAllButtonState() {
    const selectAllButton = document.querySelector(".selectAll");
    const checkboxes = [...document.querySelectorAll(".admin-page__users-user .delete-check-box.test-check-box")];
    const selectedCheckboxes = checkboxes.filter(checkbox => checkbox.checked);
    const allChecked = checkboxes.length > 0 && checkboxes.every(checkbox => checkbox.checked);
    if (selectAllButton) {
        selectAllButton.textContent = allChecked ? "Зняти вибір" : "✅ Обрати всі";
        selectAllButton.disabled = checkboxes.length === 0 || currentPassingActionInProgress;
        selectAllButton.setAttribute("aria-pressed", String(allChecked));
    }

    const hasSelection = selectedCheckboxes.length > 0;
    const deleteSelectedButton = document.querySelector(".delete-current-passing-users");
    const finishSelectedButton = document.querySelector(".admin-page__finish-test");
    if (deleteSelectedButton) deleteSelectedButton.disabled = !hasSelection || currentPassingActionInProgress;
    if (finishSelectedButton) finishSelectedButton.disabled = !hasSelection || currentPassingActionInProgress;
    document.querySelectorAll(".result-item__name_btn_remove, .result-item__name_btn_finish")
        .forEach(button => {
            button.disabled = currentPassingActionInProgress;
        });
}

function getSelectedUsers() {
    const selectedEmails = [...document.querySelectorAll(
        ".admin-page__users-user .delete-check-box.test-check-box:checked"
    )]
        .map(checkbox => checkbox.closest(".admin-page__users-user")?.dataset.userEmail)
        .filter(Boolean);

    return [...new Set(selectedEmails)]
        .map(email => currentPassingUsers.get(String(email)))
        .filter(Boolean);
}

/**
 * Ініціалізує автоматичне оновлення сторінки.
 */
function initRefreshing() {
    const refreshProgress = async () => {
        if (progressRefreshInProgress || currentPassingActionInProgress) return;
        progressRefreshInProgress = true;
        try {
            await adminPage();
        } finally {
            progressRefreshInProgress = false;
        }
    };

    setInterval(refreshProgress, progressRefreshIntervalMs);

    document.addEventListener("visibilitychange", () => {
        if (!document.hidden) refreshProgress();
    });

    window.addEventListener("focus", refreshProgress);
}
