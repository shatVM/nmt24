import { formatClassGroup } from "./formatClassName.js";
import * as impPopups from "./popups.js";
import * as impSubject200 from "../convert200.js";
import * as impHttp from "../http/api-router.js";
import * as importConfig from "../dev/config.js";

function getResultScores(testResult) {
  const subjectId = testResult.subject;
  const subjectName = impSubject200.subjects200[subjectId];
  const nmt = impSubject200[subjectName]?.[testResult.testScore];
  let nmt200 = nmt || "Не склав";
  let nmt12 = null;

  for (const key in impSubject200.mark12) {
    if (nmt200 === "Не склав") {
      nmt12 = 3;
      break;
    }
    if (nmt200 < key) {
      nmt12 = impSubject200.mark12[key] - 1;
      break;
    }
  }

  if (nmt12 === null) {
    nmt12 = 1;
  }

  if (Number(subjectId) === 8) {
    nmt12 = Math.round(testResult.testScore / testResult.generalAnswers * 10);
    nmt200 = "";
  }

  return { nmt200, nmt12 };
}

function parseAnswerDate(value) {
  const stringValue = String(value ?? "").trim();
  const numericValue = Number(stringValue);
  return stringValue && Number.isFinite(numericValue)
    ? new Date(numericValue)
    : new Date(stringValue);
}

export function createUserBlockAdm(
  block,
  testInfo,
  userResultsArray,
  userId = null,
  group = null,
  subgroup = null,
  subject = null,
  variant = null,
  passDate = null,
  mark = null,
) {
  const testsById = new Map((testInfo || []).map((test) => [String(test.testId), test]));
  let userInfo = userResultsArray.filter((item) => {
    const testName = testsById.get(String(item.testId))?.name || "";
    const itemVariant = testName.trim().split(/\s+/)[2] || "";
    const itemMark = mark == null ? null : getResultScores(item).nmt12;
    return (
      (userId == null || String(item.userid) === String(userId)) &&
      (group == null || String(item.group ?? "").trim() === String(group).trim()) &&
      (subgroup == null || String(item.subgroup ?? "").trim() === String(subgroup).trim()) &&
      (subject == null || String(item.subject) === String(subject)) &&
      (variant == null || itemVariant === String(variant)) &&
      (mark == null || String(itemMark) === String(mark))
    );
  });

  if (passDate != null) {
    userInfo = userInfo.filter((item) => {
      const itemDate = parseAnswerDate(item.passDate);
      const selectedDate = parseAnswerDate(passDate);
      return itemDate.getFullYear() === selectedDate.getFullYear() &&
        itemDate.getMonth() === selectedDate.getMonth() &&
        itemDate.getDate() === selectedDate.getDate();
    });
  }

  userInfo.forEach((testResult) => {
    block.appendChild(createSubjectResultBlock(testInfo, testResult, true));
  });
}

export function createUserBlock(
  block,
  testInfo,
  userResultsArray,
  userId = null,
  group = null,
  subgroup = null,
  subject = null,
  variant = null,
  passDate = null,
  mark = null,
) {
  let userInfo = userResultsArray;

  userInfo = userResultsArray.filter((item) => {
    return (
      (userId == null || item.userid == userId) &&
      (group == null || item.group == group) &&
      (subgroup == null || item.subgroup == subgroup) &&
      (subject == null || item.subject == subject) &&
      (variant == null || item.variant === variant) &&
      (mark == null || item.mark == mark)
    );
  });

  //console.log("userInfo", userInfo);


  if (passDate) {
    userInfo = userInfo.filter((item) => {
      return (
        new Date(item.passDate).setHours(0, 0, 0, 0) ==
        new Date(passDate).setHours(0, 0, 0, 0)
      );
    });
  }

  userInfo = userInfo.sort((a, b) => {
    return b.passDate - a.passDate;
  });

  userInfo.forEach((testResult) => {
    block.appendChild(createSubjectResultBlock(testInfo, testResult));
  });
}

export function createSubjectResultBlock(
  testInfo,
  testResult,
  isAdmin = false
) {
  //let username = testResult.username;
  let subjectId = testResult.subject;
  let answersObj = testResult.answersArray;
  let score = testResult.testScore;
  //let generalScore = testResult.generalAnswers;
  if (answersObj) {
    answersObj = JSON.parse(answersObj);
  }

  const { nmt200, nmt12 } = getResultScores(testResult);

  //console.log(testResult)
  let subjectElement = document.createElement("div");
  subjectElement.classList.add("user-results__item", "result-item");
  const userName = testResult.username || "";
  const displayClassGroup = formatClassGroup(
    testResult.group,
    testResult.subgroup
  );
  const nameParts = userName.trim().split(/\s+/).filter(Boolean);
  const firstNameParts = isAdmin ? nameParts.slice(0, 2).join(" ") : userName;
  const patronymic = isAdmin ? nameParts.slice(2).join(" ") : "";
  const adminNameMarkup = `<span class="result-item__name-primary">${firstNameParts}</span>${patronymic
    ? ` <span class="result-item__patronymic">${patronymic}</span>`
    : ""}`;
  const userLink = isAdmin && testResult.userid
    ? `<a class="admin-user-link" href="adminPageUsers.html?userId=${encodeURIComponent(testResult.userid)}">${adminNameMarkup}</a>`
    : isAdmin ? adminNameMarkup : userName;
  const userIdentity = isAdmin
    ? `<div class="result-item__identity">
        <h2 class="result-item__name" title="${userName}">${userLink}</h2>
        ${displayClassGroup
          ? `<span class="result-item__class" title="${displayClassGroup}">${displayClassGroup}</span>`
          : ""}
      </div>`
    : `<h2 class="result-item__name">${userLink} ${displayClassGroup}</h2>`;
  const test = testInfo.find((obj) => String(obj.testId) === String(testResult.testId));
  const displayedVariant = test?.name?.trim().split(/\s+/)[2] || "";
  subjectElement.dataset.subject = String(subjectId);
  subjectElement.dataset.variant = String(displayedVariant ?? "");
  subjectElement.dataset.mark = String(nmt12 ?? "");
  subjectElement.dataset.passDate = String(testResult.passDate ?? "");
  subjectElement.dataset.userId = String(testResult.userid ?? "");
  subjectElement.dataset.group = String(testResult.group ?? "").trim();
  subjectElement.dataset.subgroup = String(testResult.subgroup ?? "").trim();
  subjectElement.innerHTML = `
    <div class="result-item__info">
    ${isAdmin ? "<input type='checkbox' class='delete-check-box test-check-box'>" : ""}
      ${userIdentity}
      <h3 class="result-item__title">${setSubjectNameBySubject(+testResult.subject)}  
    <span class="result-item__test-name"><b><a class="aTagToDocument" target="_blank" href=${isAdmin ? "https://docs.google.com/document/d/" + testResult.testId : "#"
    }>${displayedVariant}</a></b></span>
      </h3>      
      <span class="result-item__date">Дата: ${formatMillisecondsToDateTime(testResult.passDate).formattedDateTime
    }</span>
      <p class="result-item__score">   
          <span>Відповіді: </span>  
          <span class="user-score"><b>${testResult.testScore}</b></span> з
          <span class="general-score"><b>${testResult.generalAnswers}</b></span>
          ${nmt200 ? `НМТ: <b>${nmt200}</b>` : ""}       
          Оцінка: <b>${nmt12}</b> 
        </p>
        ${isAdmin ? "<button type='button' class='admin-page__delete icon-action-button' aria-label='Видалити результат' title='Видалити результат'><img src='img/trash.svg' alt=''></button>" : ""}
        ${isAdmin ? "<button type='button' class='admin-page__hide icon-action-button' aria-label='Приховати результат' title='Приховати результат'><img src='img/eye-off.svg' alt=''></button>" : ""}
    </div>  
    <div class="result-item__answers answers-block"></div>
    `;

  const resultName = subjectElement.querySelector(".result-item__name");
  resultName.dataset.username = userName;
  resultName.dataset.group = String(testResult.group || "").trim();
  resultName.dataset.subgroup = String(testResult.subgroup || "").trim();

  let deleteButton = subjectElement.querySelector(".admin-page__delete");
  if (deleteButton) {
    if (isAdmin) {
      deleteButton.addEventListener("click", async function () {
        let main = document.querySelector("main");
        let popupText = `
          Видалити відповідь з ID <b> ${testResult._id
          } - ${setSubjectNameBySubject(+subjectId)}</b> користувача: <b>${testResult.username
          }</b>
          `;

        let popupObj = impPopups.yesNoPopup(popupText);
        main.appendChild(popupObj.popup);
        let yesButton = popupObj.yesButton;
        yesButton.addEventListener("click", async function (e) {
          e.preventDefault();
          popupObj.popup.remove();
          let deleteResponse = await impHttp.deleteUserAnswer(testResult._id);
          if (deleteResponse.status == 200) {
            subjectElement.remove();
          } else {
            alert("Помилка видалення відповіді!");
          }
        });
        let noButton = popupObj.noButton;
        noButton.addEventListener("click", async function (e) {
          e.preventDefault();
          popupObj.popup.remove();
        });
      });
    } else {
      deleteButton.remove();
    }
  }


  //Приховати елемент з класом user-results__item в якому натиснули на кнопку 
  let hideButton = subjectElement.querySelector(".admin-page__hide");
  if (hideButton) {
    hideButton.addEventListener("click", function () {
      //subjectElement.style.display = "none";
      subjectElement.remove();
    });
  }


  let infoBlock = subjectElement.querySelector(".result-item__info");
  if (infoBlock) {
    infoBlock.addEventListener("click", function (event) {
      if (event.target.closest("button, input, a")) {
        return;
      }

      subjectElement.classList.toggle("active");

      let corectAnswersArray = testInfo?.filter(
        (obj) => obj.testId === testResult.testId
      );

      corectAnswersArray = JSON.parse(corectAnswersArray[0].questions);

      //Масив запитань
      let tasksArray = [];
      corectAnswersArray.forEach((e) => {
        tasksArray.push(e.body);
      });

      //Масив правильних відповідей
      let CAArray = [];
      corectAnswersArray.forEach((e) => {
        CAArray.push(e.correctAnswers);
      });

      console.log("CAArray ", CAArray);

      let answersBlock = subjectElement.querySelector(".answers-block");
      if (!answersBlock) {
        return;
      }
      answersBlock.innerHTML = "";
      answersObj.forEach((answerObj, index) => {
        let element = document.createElement("div");
        element.classList.add("answers-block__answer");
        element.innerHTML = `
          <p class="test-body__task-number">Завдання: ${answerObj.question + 1
          }</p>
          <div class = 'test-body__task-question'>
          Переглянути запитання
          </div>
          <div>
            <span>Отримана відповідь: </span><span class = 'answers'></span><br>
            <span>Правильна відповідь: </span><span class = 'correct-answers'></span>
          </div>           
          `;

        let showQuestionButton = element.querySelector(
          ".test-body__task-question"
        );
        if (showQuestionButton && importConfig.showQuestion) {
          showQuestionButton.addEventListener("click", function () {
            showQuestionButton.classList.toggle("active");
            if (showQuestionButton.classList.contains("active")) {
              showQuestionButton.innerHTML = tasksArray[answerObj.question];
            } else {
              showQuestionButton.innerHTML = "Переглянут запитання";
            }
          });
        } else {
          showQuestionButton.innerHTML = "Перегляд запитаннь заблоковано";
        }

        let answersElement = element.querySelector(".answers");
        let correctAnswers = CAArray[answerObj.question];

        if (subjectId == 3) {
          answerObj.answer = translateAnswers(answerObj.answer, "eng");
          correctAnswers = translateAnswers(correctAnswers, "eng");
        }
        //console.log('showUserAnswersInProfile ', importConfig.showUserAnswers);
        answerObj.answer.forEach((answer, index) => {
          let correctAnswerElement = correctAnswers[index];


          if (importConfig.showUserAnswers == 0) {
            answersElement.innerHTML += `<b > 🔐</b>`;
          } else {
            if (answer != correctAnswerElement) {
              answersElement.innerHTML += `<b class = "answer_wrong"> ${answer ? answer : "🤡"
                }</b>`;
            } else {
              answersElement.innerHTML += `<b > ${answer}</b>`;
            }

          }
        });

        //});
        // answersBlock.appendChild(element);

        //Створення блоку привильних відповідей
        let corectAnswersElement = element.querySelector(".correct-answers");
        //console.log(corectAnswersArray[answerObj.question])
        //let correctAnswers = CAArray[answerObj.question];
        if (correctAnswers) {
          // if (subjectId == 3) {
          //   correctAnswers = translateAnswers(correctAnswers, "eng");
          // }
          correctAnswers.forEach((e) => {
            if (importConfig.showCorrectAnswers) {
              corectAnswersElement.innerHTML += `<b> ${e}</b>`;
            } else {
              corectAnswersElement.innerHTML += `<b> 🔐</b>`;
            }
          });

          answersBlock.appendChild(element);
        }
        if (answersElement.innerText != corectAnswersElement.innerText) {
          // answersElement.classList.add("answer_wrong");
        }
      });
    });
  }

  return subjectElement;
}

export function setSubjectNameBySubject(subjectCode) {
  let subject = "";
  switch (+subjectCode) {
    case 0:
      subject = "Історія України";
      break;
    case 1:
      subject = "Математика";
      break;
    case 2:
      subject = "Українська мова";
      break;
    case 3:
      subject = "Англійська мова";
      break;
    case 4:
      subject = "Фізика";
      break;
    case 5:
      subject = "Хімія";
      break;
    case 6:
      subject = "Біологія";
      break;
    case 7:
      subject = "Географія";
      break;
    case 8:
      subject = "Інформатика";
      break;
    case 9:
      subject = "Українська література";
      break;
  }

  return subject;
}

function formatMillisecondsToDateTime(milliseconds) {
  // Створимо новий об'єкт Date, передавши йому кількість мілісекунд
  var date = new Date(milliseconds);

  // Отримаємо день, місяць і рік
  var day = date.getDate();
  var month = date.getMonth() + 1; // Місяці в JavaScript починаються з 0, тому потрібно додати 1
  var year = date.getFullYear();

  // Отримаємо години і хвилин
  var hours = date.getHours();
  var minutes = date.getMinutes();

  // Додамо нуль перед днем, місяцем, годинами і хвилинами, якщо вони менше 10
  if (day < 10) {
    day = "0" + day;
  }
  if (month < 10) {
    month = "0" + month;
  }
  if (hours < 10) {
    hours = "0" + hours;
  }
  if (minutes < 10) {
    minutes = "0" + minutes;
  }

  // Форматуємо дату та час у вигляді "дд.мм.рррр гг:хв"
  var formattedDateTime =
    day + "." + month + "." + year + " " + hours + ":" + minutes;
  var formattedDate = day + "." + month + "." + year;

  // Повертаємо отриману дату та час
  return { formattedDateTime, formattedDate };
}

function translateAnswers(answersArray, lang) {
  if (lang == "eng") {
    answersArray.forEach((answer, i) => {
      switch (answer) {
        case "А":
          answersArray[i] = "A";
          break;
        case "Б":
          answersArray[i] = "B";
          break;
        case "В":
          answersArray[i] = "C";
          break;
        case "Г":
          answersArray[i] = "D";
          break;
        case "Д":
          answersArray[i] = "E";
          break;
        case "Е":
          answersArray[i] = "F";
          break;
        case "Є":
          answersArray[i] = "G";
          break;
        case "Ж":
          answersArray[i] = "H";
          break;
      }
    });
  } else if (lang == "ua") {
    answersArray.forEach((answer, i) => {
      switch (answer) {
        case "A":
          answersArray[i] = "А";
          break;
        case "B":
          answersArray[i] = "Б";
          break;
        case "C":
          answersArray[i] = "В";
          break;
        case "D":
          answersArray[i] = "Г";
          break;
        case "E":
          answersArray[i] = "Д";
          break;
        case "F":
          answersArray[i] = "Е";
          break;
        case "G":
          answersArray[i] = "Є";
          break;
        case "H":
          answersArray[i] = "Ж";
          break;
      }
    });
  }

  return answersArray;
}
