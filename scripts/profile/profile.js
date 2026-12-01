import * as impHttp from "../http/api-router.js";
import { client_url } from "../dev/config.js";
import * as impCreateAnswers from "../components/createAnswersBlock.js";
import { formatClassName } from "../components/formatClassName.js";

profilePage();

async function profilePage() {
  let authResponse = await impHttp.isAuth();

  if (authResponse.status == 200) {
    let profileInfo = authResponse.data;

    await openProfilePage(profileInfo);
  } else {
    location.href = client_url;
  }
}


export async function openProfilePage(profileInfo) {
  let testsInfo = [];
  let profileInfoBlock = document.querySelector(".profile-info");
  if (!profileInfoBlock) {
    return;
  }

  let profileBody = profileInfoBlock.querySelector(".profile-info_body");
  if (!profileBody) {
    return;
  }
  console.log(profileInfo);
  let imgString = "";
  if (profileInfo.profilePictureURL) {
    imgString = `<img src="${profileInfo.profilePictureURL}" class="profilepicture" alt="picture" width="50px" height="50px">`;
  }
  profileBody.innerHTML = `
  <div class="profile-content-wrapper">
    <div class="profile-panel__controls">
      <button class="profile-info-button hide-button" type="button" aria-expanded="true" aria-controls="profile-details-body profile-progress">Згорнути</button>
    </div>
    <section class="profile-details">
      <div class="profile-details__identity">
        ${imgString}
        <h2 class="profile-info-title profile-info__name">${profileInfo.name}</h2>
      </div>
      <div class="profile-details__body" id="profile-details-body">
        <div class="profile-text-details">
          <p class="profile-info-text profile-info__email"><strong>Email:</strong><span>${profileInfo.email}</span></p>
          <p class="profile-info-text profile-info__group"><strong>Група:</strong><span>${formatClassName(profileInfo.group)}</span></p>
          <p class="profile-info-text profile-info__passedTests"><strong>Пройдено тестів:</strong><span class="profile-info__passedTestsNumber"></span></p>
        </div>
        <div class="profile-info__buttons">
          <button class="profile-info-button logout-button">Вийти з аккаунту</button>
        </div>
      </div>
    </section>
    <section class="profile-progress" id="profile-progress">
      <div class="profile-progress__header">
        <h2 class="profile-info-title">Прогрес</h2>
      </div>
      <div class="progress-bars-container" id="progress-bars-container">
        <p>Дані про прогрес завантажуються...</p>
      </div>
    </section>
  </div>
`;

  let logoutButton = document.querySelector(".logout-button");
  if (logoutButton) {
    logoutButton.addEventListener("click", function () {
      localStorage.removeItem("token");
      location.href = client_url;
    });
  }

  let profilePanel = profileBody.querySelector(".profile-content-wrapper");
  let hideButton = profileBody.querySelector(".hide-button");
  const progressContainer = document.querySelector("#progress-bars-container");
  const profileDetailsBody = profileBody.querySelector("#profile-details-body");
  const profileProgress = profileBody.querySelector("#profile-progress");
  if (hideButton && profilePanel && profileDetailsBody && profileProgress) {
    hideButton.addEventListener("click", function() {
      const isExpanded = hideButton.getAttribute("aria-expanded") === "true";
      profilePanel.classList.toggle("is-collapsed", isExpanded);
      hideButton.setAttribute("aria-expanded", String(!isExpanded));
      hideButton.textContent = isExpanded ? "Розгорнути" : "Згорнути";
      profileDetailsBody.setAttribute("aria-hidden", String(isExpanded));
      profileProgress.setAttribute("aria-hidden", String(isExpanded));
    });
  }

  let profilePic = document.querySelector(".profilepicture");
  if (profilePic) {
    profilePic.addEventListener("click", async function () {
      let tag = prompt("Введіть свій тег гравця, наприклад, #L1O4R8E8M")
      if (tag) {
        let bsResponse = await impHttp.getBrawlStarsData(tag);
        if (bsResponse.status == 200) {
          await impHttp.setUserParam("profilePictureURL", `https://cdn.brawlify.com/profile/${bsResponse.data.icon.id}.png?v=1`)
          location.reload()
        }
      }
    });
  }


  let resultsBlock = document.querySelector(".user-results");

  if (!resultsBlock) {
    return;
  }
  resultsBlock.innerHTML = "";

  let userTestsResponse = await impHttp.getUserAnswers(profileInfo.id);
  if (userTestsResponse.status == 200) {
    let userTestsInfo = userTestsResponse.data;
    //console.log(userTestsInfo);
    let testsIds = [];
    userTestsInfo.forEach((test) => {
      testsIds.push(test.testId);
    });
    testsIds = [...new Set(testsIds)];
    console.log(testsIds);
    const passedTestsNumber = document.querySelector(".profile-info__passedTestsNumber");
    if (passedTestsNumber) {
      passedTestsNumber.innerText = `${userTestsInfo.length}`;
    }
    //console.log(document.getElementsByClassName("profile-info__passedTestsNumber")[0]);
    //let passedTestsNumber = ocument.getElementbyClassName(".profile-info__passedTestsNumber")

    let allTestsResponse = await impHttp.getAllTestsFromDB(testsIds);
    if (allTestsResponse.status != 200) {
      return alert("Неможливо отримати тест");
    }
    testsInfo = allTestsResponse.data;
    setupProfileResultFilters(
      userTestsInfo,
      testsInfo,
      resultsBlock,
      profileInfo.roles.includes("ADMIN"),
      progressContainer
    );
  }
}

function setupProfileResultFilters(
  userResults,
  tests,
  resultsBlock,
  isAdmin,
  progressContainer
) {
  const subjectSelect = document.querySelector(".selectSubject");
  const variantSelect = document.querySelector(".selectVariant");
  const dateInput = document.querySelector(".selectDate");
  const markSelect = document.querySelector(".selectMark");

  function getUniqueValues(items, property) {
    return [...new Set(
      items
        .map((item) => item[property])
        .filter((value) => value !== null && value !== undefined && String(value).trim() !== "")
        .map(String)
    )].sort((left, right) => {
      const leftNumber = Number(left);
      const rightNumber = Number(right);
      return Number.isFinite(leftNumber) && Number.isFinite(rightNumber)
        ? leftNumber - rightNumber
        : left.localeCompare(right, "uk", { numeric: true });
    });
  }

  function setOptions(select, defaultLabel, values, getLabel = (value) => value) {
    if (!select) {
      return;
    }

    select.innerHTML = "";
    const defaultOption = document.createElement("option");
    defaultOption.value = "null";
    defaultOption.textContent = defaultLabel;
    select.appendChild(defaultOption);

    values.forEach((value) => {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = getLabel(value);
      select.appendChild(option);
    });
  }

  setOptions(
    subjectSelect,
    "Всі предмети",
    getUniqueValues(userResults, "subject"),
    (subject) => impCreateAnswers.setSubjectNameBySubject(Number(subject)) || subject
  );
  setOptions(markSelect, "Всі оцінки", getUniqueValues(userResults, "mark"));

  function updateVariants() {
    const selectedSubject = subjectSelect?.value;
    const subjectResults = selectedSubject && selectedSubject !== "null"
      ? userResults.filter((result) => String(result.subject) === selectedSubject)
      : userResults;
    const currentVariant = variantSelect?.value;
    const variants = getUniqueValues(subjectResults, "variant");

    setOptions(variantSelect, "Всі варіанти", variants);
    if (currentVariant && variants.includes(currentVariant)) {
      variantSelect.value = currentVariant;
    }
  }

  function renderResults() {
    const selectedSubject = subjectSelect?.value;
    const selectedVariant = variantSelect?.value;
    const selectedMark = markSelect?.value;
    const selectedDate = dateInput?.value;
    const [year, month, day] = selectedDate
      ? selectedDate.split("-").map(Number)
      : [];

    const filteredResults = userResults
      .filter((result) => {
        if (selectedSubject && selectedSubject !== "null" && String(result.subject) !== selectedSubject) {
          return false;
        }
        if (selectedVariant && selectedVariant !== "null" && String(result.variant) !== selectedVariant) {
          return false;
        }
        if (selectedMark && selectedMark !== "null" && String(result.mark) !== selectedMark) {
          return false;
        }
        if (selectedDate) {
          const resultDate = new Date(result.passDate);
          if (
            Number.isNaN(resultDate.getTime()) ||
            resultDate.getFullYear() !== year ||
            resultDate.getMonth() !== month - 1 ||
            resultDate.getDate() !== day
          ) {
            return false;
          }
        }
        return true;
      })
      .sort((left, right) => new Date(right.passDate) - new Date(left.passDate));

    resultsBlock.innerHTML = "";
    if (filteredResults.length > 0) {
      if (isAdmin) {
        impCreateAnswers.createUserBlockAdm(resultsBlock, tests, filteredResults);
      } else {
        impCreateAnswers.createUserBlock(resultsBlock, tests, filteredResults);
      }
    } else {
      const emptyState = document.createElement("p");
      emptyState.className = "profile-results-empty";
      emptyState.textContent = "За вибраними фільтрами результатів немає.";
      resultsBlock.appendChild(emptyState);
    }

    updateProfileProgress(resultsBlock, progressContainer);
  }

  updateVariants();
  subjectSelect?.addEventListener("change", function() {
    if (variantSelect) {
      variantSelect.value = "null";
    }
    updateVariants();
    renderResults();
  });
  variantSelect?.addEventListener("change", renderResults);
  dateInput?.addEventListener("change", renderResults);
  markSelect?.addEventListener("change", renderResults);
  renderResults();
}

function updateProfileProgress(resultsBlock, progressContainer) {
  if (!progressContainer) {
    return;
  }

  const testsProgress = Array.from(resultsBlock.querySelectorAll(".result-item"))
    .map((item) => {
      const titleElement = item.querySelector(".result-item__title");
      const scoreElement = item.querySelector(".result-item__score");
      const correct = parseInt(scoreElement?.querySelector(".user-score b")?.innerText, 10);
      const total = parseInt(scoreElement?.querySelector(".general-score b")?.innerText, 10);

      if (!titleElement || !Number.isFinite(correct) || !Number.isFinite(total) || total <= 0) {
        return null;
      }

      return {
        test: titleElement.innerText.trim(),
        correct,
        total
      };
    })
    .filter(Boolean);

  progressContainer.innerHTML = createProgressBars(testsProgress);
}

function createProgressBars(testsProgress) {
  if (!testsProgress || testsProgress.length === 0) {
    return '<p>Немає даних про прогрес.</p>';
  }

  return testsProgress.map(testData => {
    const percentage = (testData.correct / testData.total) * 100;
    return `
      <div class="subject-progress">
        <div class="subject-progress-info">
            <span class="subject-name">${testData.test}</span>
            <span class="subject-stats">${testData.correct} з ${testData.total}</span>
        </div>
        <div class="progress-bar-container">
          <div class="progress-bar" style="width: ${percentage}%;"></div>
        </div>
      </div>
    `;
  }).join('');
}
