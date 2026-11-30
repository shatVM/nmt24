import * as adminPage from "./adminPage.js";
import * as importConfig from "../dev/config.js";
import { formatClassName } from "../components/formatClassName.js";

function showExportModal(target = "excel") {
  if (document.getElementById("exportModal")) return;

  const modal = document.createElement("div");
  modal.id = "exportModal";
  modal.style.position = "fixed";
  modal.style.top = "50%";
  modal.style.left = "50%";
  modal.style.transform = "translate(-50%, -50%)";
  modal.style.background = "white";
  modal.style.padding = "20px";
  modal.style.boxShadow = "0px 0px 10px rgba(0,0,0,0.3)";

  const fields = new Set();
  document
    .querySelectorAll(".user-results__item .result-item__title")
    .forEach((item) => {
      fields.add(item.childNodes[0].textContent.trim());
    });

  const sortedFields = Array.from(fields).sort((a, b) => {
    const order = [
      "Українська мова",
      "Математика",
      "Історія України",
      "Англійська мова",
    ];
    const indexA = order.includes(a)
      ? order.indexOf(a)
      : order.length + a.localeCompare(b);
    const indexB = order.includes(b)
      ? order.indexOf(b)
      : order.length + b.localeCompare(a);
    return indexA - indexB;
  });

  const fieldArray = ["ПІБ", ...sortedFields];

  const orderContainer = document.createElement("ul");
  orderContainer.className = "export-block";
  orderContainer.style.listStyle = "none";
  orderContainer.style.padding = "0";
  orderContainer.style.marginBottom = "10px";

  fieldArray.forEach((field) => {
    const li = document.createElement("li");
    li.style.display = "flex";
    li.style.alignItems = "center";
    li.style.cursor = "grab";
    li.draggable = true;
    if (field === "ПІБ") {
      li.innerHTML = `<div><input type='checkbox' class='test-check-box' value='${field}' checked> <span>${field} </span></div>
                        <input type='number' class='column-width' value='200' style='width: 60px; margin-left: 10px;'>`;
    } else {
      li.innerHTML = `<div><input type='checkbox' class='test-check-box' value='${field}' checked><span> ${field} </span></div>
            <input type='number' class='column-width' value='100' style='width: 60px; margin-left: 10px;'>`;
    }

    orderContainer.appendChild(li);

    li.addEventListener("dragstart", (e) => {
      e.dataTransfer.setData("text/plain", field);
    });
  });

  orderContainer.addEventListener("dragover", (e) => {
    e.preventDefault();
  });

  orderContainer.addEventListener("drop", (e) => {
    e.preventDefault();
    const draggedField = e.dataTransfer.getData("text/plain");
    const items = [...orderContainer.children];
    const draggedIndex = items.findIndex((li) =>
      li.textContent.includes(draggedField)
    );
    const targetIndex = items.findIndex((li) => li.contains(e.target));

    if (
      draggedIndex !== -1 &&
      targetIndex !== -1 &&
      draggedIndex !== targetIndex
    ) {
      orderContainer.insertBefore(items[draggedIndex], items[targetIndex]);
    }
  });

  modal.appendChild(orderContainer);

  // Додати чекбокс для збору оцінок
  const collectMarksContainer = document.createElement("div");
  collectMarksContainer.innerHTML = `<input type='checkbox' class='collect-marks-checkbox' id='collectMarksCheckbox' id='collectMarksCheckbox'> <label for='collectMarksCheckbox' сlass=''>Збирати оцінки</label>`;
  modal.appendChild(collectMarksContainer);

  const exportButton = document.createElement("button");
  const isGoogleSheets = target === "sheets";
  exportButton.textContent = isGoogleSheets
    ? "Створити Google-таблицю"
    : "Експортувати";
  exportButton.className = "test-footer__button test-footer__submit";
  exportButton.onclick = () =>
    isGoogleSheets
      ? exportToGoogleSheets(orderContainer, exportButton, modal)
      : exportToExcel(orderContainer);
  modal.appendChild(exportButton);

  const closeButton = document.createElement("button");
  closeButton.textContent = "Закрити";
  closeButton.className = "test-footer__button admin-page__delete";
  closeButton.onclick = () => document.body.removeChild(modal);
  closeButton.style.marginLeft = "10px";
  modal.appendChild(closeButton);

  document.body.appendChild(modal);
}

function getSubjectExportData(orderContainer) {
  const collectMarks = document.getElementById("collectMarksCheckbox").checked;
  const classes = new Map();

  document.querySelectorAll(".user-results__item").forEach((item) => {
    const nameElement = item.querySelector(".result-item__name");
    const name =
      nameElement?.dataset.username || nameElement?.textContent.trim() || "";
    const group = String(nameElement?.dataset.group || "").trim() || "Без класу";

    if (!classes.has(group)) {
      classes.set(group, new Map());
    }
    const students = classes.get(group);
    if (!students.has(name)) {
      students.set(name, { ПІБ: name });
    }

    const subject =
      item
        .querySelector(".result-item__title")
        ?.childNodes[0].textContent.trim() || "";
    const scoreText =
      item.querySelector(".result-item__score")?.textContent || "";

    const nmtMatch = scoreText.match(/НМТ:\s*([^\n]+)/);
    const nmt = nmtMatch ? nmtMatch[1].trim() : "";

    const markMatch = scoreText.match(/Оцінка:\s*(\d+)/);
    const mark = markMatch ? markMatch[1].trim() : "";

    if (collectMarks) {
      students.get(name)[`${subject} (НМТ)`] = nmt;
      students.get(name)[`${subject} (Оцінка)`] = mark;
    } else {
      students.get(name)[subject] = nmt;
    }
  });

  const headers = [];
  const columnWidths = [];

  [...orderContainer.children].forEach((li) => {
    const checkbox = li.querySelector(".test-check-box");
    const widthInput = li.querySelector(".column-width");

    if (checkbox.checked) {
      const field = checkbox.value;
      if (field === "ПІБ") {
        headers.push(field);
        columnWidths.push(parseInt(widthInput.value));
      } else {
        if (collectMarks) {
          headers.push(`${field} (НМТ)`);
          columnWidths.push(parseInt(widthInput.value));
          headers.push(`${field} (Оцінка)`);
          columnWidths.push(parseInt(widthInput.value));
        } else {
          headers.push(field);
          columnWidths.push(parseInt(widthInput.value));
        }
      }
    }
  });

  if (headers.length === 0) {
    throw new Error("Оберіть хоча б одну колонку для експорту.");
  }
  if (classes.size === 0) {
    throw new Error("Немає результатів для експорту.");
  }

  const data = [headers];
  const sheetTitles = new Set();
  const sheets = Array.from(classes, ([group, students]) => {
    const titleBase = (formatClassName(group) || "Без класу")
      .replace(/[\[\]:*?\/\\]/g, "-")
      .slice(0, 100);
    let title = titleBase;
    let suffix = 2;
    while (sheetTitles.has(title.toLocaleLowerCase())) {
      const suffixText = ` (${suffix})`;
      title = `${titleBase.slice(0, 100 - suffixText.length)}${suffixText}`;
      suffix += 1;
    }
    sheetTitles.add(title.toLocaleLowerCase());

    const sheetData = [headers];
    students.forEach((entry) => {
      sheetData.push(headers.map((header) => entry[header] || ""));
    });
    data.push(...sheetData.slice(1));
    return { title, data: sheetData };
  });

  return { data, columnWidths, sheets };
}

function exportToExcel(orderContainer) {
  let exportData;
  try {
    exportData = getSubjectExportData(orderContainer);
  } catch (error) {
    alert(error.message);
    return;
  }

  const { data, columnWidths } = exportData;
    const ws = XLSX.utils.aoa_to_sheet(data);
    ws['!cols'] = columnWidths.map(width => ({ wpx: width }));
    
    const lastColumn = XLSX.utils.encode_col(headers.length - 1);
    ws['!autofilter'] = { ref: `A1:${lastColumn}1` };

    // Apply styles
    const range = XLSX.utils.decode_range(ws['!ref']);
    for (let R = range.s.r; R <= range.e.r; ++R) {
        for (let C = range.s.c; C <= range.e.c; ++C) {
            const cell_address = { c: C, r: R };
            const cell_ref = XLSX.utils.encode_cell(cell_address);
            if (!ws[cell_ref]) continue;

            if (!ws[cell_ref].s) ws[cell_ref].s = {};
            ws[cell_ref].s.font = { sz: 14 };
            ws[cell_ref].s.border = {
                top: { style: "thin", color: { auto: 1 } },
                right: { style: "thin", color: { auto: 1 } },
                bottom: { style: "thin", color: { auto: 1 } },
                left: { style: "thin", color: { auto: 1 } }
            };
        }
    }

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Результати");

    const filterParams = adminPage.getFilrationParams();
    const date = filterParams.date;
    let filename = "results.xlsx";
    if (date) {
        const d = new Date(date);
        const year = d.getFullYear();
        const month = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        filename = `results_${year}-${month}-${day}.xlsx`;
    }
    XLSX.writeFile(wb, filename);
    document.body.removeChild(document.getElementById('exportModal'));
}

async function callGoogleApi(url, accessToken, method, body) {
  const request = {
    method,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
  };
  if (body !== undefined) {
    request.body = JSON.stringify(body);
  }
  const response = await fetch(url, request);
  const responseText = await response.text();
  const responseData = responseText ? JSON.parse(responseText) : {};

  if (!response.ok) {
    throw new Error(
      responseData.error?.message || `Google API error (${response.status})`
    );
  }
  return responseData;
}

function prepareGoogleSheetsData(data) {
  const sourceHeaders = data[0];
  const nmtColumnIndexes = [];
  const gradeColumnIndexes = [];

  sourceHeaders.forEach((header, index) => {
    if (header === "ПІБ") return;
    if (header.endsWith(" (Оцінка)")) {
      gradeColumnIndexes.push(index);
    } else {
      nmtColumnIndexes.push(index);
    }
  });

  const averageColumns = [];
  if (nmtColumnIndexes.length) {
    averageColumns.push({
      header: "Середній бал НМТ",
      sourceIndexes: nmtColumnIndexes,
      decimals: 0,
    });
  }
  if (gradeColumnIndexes.length) {
    averageColumns.push({
      header: "Середня оцінка",
      sourceIndexes: gradeColumnIndexes,
      decimals: 1,
    });
  }

  const displayHeaders = sourceHeaders.map((header) =>
    header.replace(/ \((НМТ|Оцінка)\)$/, "\n($1)")
  );
  const values = [
    displayHeaders.concat(averageColumns.map(({ header }) => header)),
  ];
  data.slice(1).forEach((sourceRow) => {
    const row = sourceRow.map((value, index) => {
      if (sourceHeaders[index] === "ПІБ" || value === "") return value;
      const number = Number(String(value).trim().replace(",", "."));
      return Number.isFinite(number) ? number : "";
    });

    const averages = averageColumns.map(({ sourceIndexes, decimals }) => {
      const scores = sourceIndexes
        .map((index) => row[index])
        .filter((value) => Number.isFinite(value));
      if (scores.length === 0) return "";
      const average = scores.reduce((sum, score) => sum + score, 0) / scores.length;
      const multiplier = 10 ** decimals;
      return Math.round(average * multiplier) / multiplier;
    });
    values.push(row.concat(averages));
  });

  const numericColumnFormats = sourceHeaders.reduce((formats, header, index) => {
    if (header !== "ПІБ") {
      formats.push({ columnIndex: index, pattern: "0" });
    }
    return formats;
  }, []);
  averageColumns.forEach(({ header }, index) => {
    numericColumnFormats.push({
      columnIndex: sourceHeaders.length + index,
      pattern: header === "Середня оцінка" ? "0.#" : "0",
    });
  });

  return { values, numericColumnFormats };
}

function createSheetFormattingRequests(
  sheetId,
  rowCount,
  columnCount,
  numericColumnFormats
) {
  const border = {
    style: "SOLID",
    color: { red: 0, green: 0, blue: 0 },
  };
  const requests = [
    {
      updateSheetProperties: {
        properties: {
          sheetId,
          gridProperties: { frozenColumnCount: 1 },
        },
        fields: "gridProperties.frozenColumnCount",
      },
    },
    {
      repeatCell: {
        range: {
          sheetId,
          startRowIndex: 0,
          endRowIndex: rowCount,
          startColumnIndex: 0,
          endColumnIndex: columnCount,
        },
        cell: {
          userEnteredFormat: {
            textFormat: { fontSize: 12 },
            borders: {
              top: border,
              right: border,
              bottom: border,
              left: border,
            },
          },
        },
        fields:
          "userEnteredFormat.textFormat.fontSize,userEnteredFormat.borders",
      },
    },
    {
      repeatCell: {
        range: {
          sheetId,
          startRowIndex: 0,
          endRowIndex: 1,
          startColumnIndex: 0,
          endColumnIndex: columnCount,
        },
        cell: {
          userEnteredFormat: {
            textFormat: { bold: true },
            wrapStrategy: "WRAP",
          },
        },
        fields:
          "userEnteredFormat.textFormat.bold,userEnteredFormat.wrapStrategy",
      },
    },
  ];

  if (rowCount > 1) {
    numericColumnFormats.forEach(({ columnIndex, pattern }) => {
      requests.push({
        repeatCell: {
          range: {
            sheetId,
            startRowIndex: 1,
            endRowIndex: rowCount,
            startColumnIndex: columnIndex,
            endColumnIndex: columnIndex + 1,
          },
          cell: {
            userEnteredFormat: {
              numberFormat: { type: "NUMBER", pattern },
            },
          },
          fields: "userEnteredFormat.numberFormat",
        },
      });
    });
  }

  requests.push({
    updateDimensionProperties: {
      range: {
        sheetId,
        dimension: "COLUMNS",
        startIndex: 0,
        endIndex: 1,
      },
      properties: { pixelSize: 200 },
      fields: "pixelSize",
    },
  });
  if (columnCount > 1) {
    requests.push({
      updateDimensionProperties: {
        range: {
          sheetId,
          dimension: "COLUMNS",
          startIndex: 1,
          endIndex: columnCount,
        },
        properties: { pixelSize: 105 },
        fields: "pixelSize",
      },
    });
  }
  requests.push({
    autoResizeDimensions: {
      dimensions: {
        sheetId,
        dimension: "ROWS",
        startIndex: 0,
        endIndex: 1,
      },
    },
  });

  return requests;
}

function addSpreadsheetLink(modal, url, message) {
  const result = document.createElement("p");
  result.textContent = message;
  const link = document.createElement("a");
  link.href = url;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.textContent = "Відкрити Google-таблицю";
  result.append(" ", link);
  modal.appendChild(result);
}

function exportToGoogleSheets(orderContainer, exportButton, modal) {
  let sheets;
  try {
    ({ sheets } = getSubjectExportData(orderContainer));
  } catch (error) {
    alert(error.message);
    return;
  }

  const googleIdentity = window.google?.accounts?.oauth2;
  if (!googleIdentity) {
    alert(
      "Не вдалося завантажити Google Identity Services. Оновіть сторінку та спробуйте ще раз."
    );
    return;
  }
  if (!importConfig.google_sheets_client_id) {
    alert(
      "Спочатку налаштуйте окремий Google OAuth Client ID для експорту в Google Sheets."
    );
    return;
  }

  const originalButtonText = exportButton.textContent;
  exportButton.disabled = true;
  exportButton.textContent = "Підключення до Google...";

  try {
    const tokenClient = googleIdentity.initTokenClient({
      client_id: importConfig.google_sheets_client_id,
      scope: "https://www.googleapis.com/auth/drive.file",
      callback: async (tokenResponse) => {
        let spreadsheet;
        let dataWritten = false;
        try {
          if (tokenResponse.error) {
            throw new Error(
              tokenResponse.error_description || tokenResponse.error
            );
          }

          exportButton.textContent = "Створення таблиці...";
          spreadsheet = await callGoogleApi(
            "https://www.googleapis.com/drive/v3/files?supportsAllDrives=true&fields=id,webViewLink",
            tokenResponse.access_token,
            "POST",
            {
              name: `Результати НМТ ${new Date().toISOString().slice(0, 10)}`,
              mimeType: "application/vnd.google-apps.spreadsheet",
              parents: [importConfig.google_sheets_folder_id],
            }
          );

          exportButton.textContent = "Запис даних...";
          const metadata = await callGoogleApi(
            `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
              spreadsheet.id
            )}?fields=sheets(properties(sheetId))`,
            tokenResponse.access_token,
            "GET"
          );
          const defaultSheetId = metadata.sheets?.[0]?.properties?.sheetId;
          if (!Number.isInteger(defaultSheetId)) {
            throw new Error("Не вдалося отримати ID початкового аркуша.");
          }

          const preparedSheets = sheets.map(({ title, data }) => ({
            title,
            ...prepareGoogleSheetsData(data),
          }));
          const sheetSetupRequests = [
            {
              updateSheetProperties: {
                properties: {
                  sheetId: defaultSheetId,
                  title: preparedSheets[0].title,
                },
                fields: "title",
              },
            },
            ...preparedSheets.slice(1).map(({ title }) => ({
              addSheet: { properties: { title } },
            })),
          ];
          await callGoogleApi(
            `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
              spreadsheet.id
            )}:batchUpdate`,
            tokenResponse.access_token,
            "POST",
            { requests: sheetSetupRequests }
          );

          const updatedMetadata = await callGoogleApi(
            `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
              spreadsheet.id
            )}?fields=sheets(properties(sheetId,title))`,
            tokenResponse.access_token,
            "GET"
          );
          const sheetIdsByTitle = new Map(
            (updatedMetadata.sheets || []).map(({ properties }) => [
              properties.title,
              properties.sheetId,
            ])
          );
          const sheetIds = preparedSheets.map(({ title }) =>
            sheetIdsByTitle.get(title)
          );
          if (sheetIds.some((sheetId) => !Number.isInteger(sheetId))) {
            throw new Error("Не вдалося отримати ID аркушів для експорту.");
          }

          for (let index = 0; index < preparedSheets.length; index += 1) {
            const sheet = preparedSheets[index];
            exportButton.textContent = `Запис даних (${index + 1}/${preparedSheets.length})...`;
            const range = `'${sheet.title.replace(/'/g, "''")}'!A1`;
            await callGoogleApi(
              `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
                spreadsheet.id
              )}/values/${encodeURIComponent(range)}?valueInputOption=RAW`,
              tokenResponse.access_token,
              "PUT",
              { values: sheet.values }
            );
          }
          dataWritten = true;

          exportButton.textContent = "Форматування таблиці...";
          const formattingRequests = preparedSheets.flatMap((sheet, index) =>
            createSheetFormattingRequests(
              sheetIds[index],
              sheet.values.length,
              sheet.values[0].length,
              sheet.numericColumnFormats
            )
          );
          await callGoogleApi(
            `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
              spreadsheet.id
            )}:batchUpdate`,
            tokenResponse.access_token,
            "POST",
            { requests: formattingRequests }
          );

          const spreadsheetUrl =
            spreadsheet.webViewLink ||
            `https://docs.google.com/spreadsheets/d/${spreadsheet.id}/edit`;
          const successMessage = document.createElement("p");
          successMessage.textContent = "Таблицю успішно створено.";
          exportButton.disabled = false;
          exportButton.textContent = "Відкрити таблицю";
          exportButton.onclick = () => {
            const spreadsheetWindow = window.open(spreadsheetUrl, "_blank");
            if (!spreadsheetWindow) {
              alert("Дозвольте спливаючі вікна для сайту та спробуйте ще раз.");
              return;
            }
            spreadsheetWindow.opener = null;
            modal.remove();
          };

          modal.appendChild(successMessage);
        } catch (error) {
          exportButton.disabled = false;
          exportButton.textContent = originalButtonText;
          if (spreadsheet?.id) {
            addSpreadsheetLink(
              modal,
              spreadsheet.webViewLink ||
                `https://docs.google.com/spreadsheets/d/${spreadsheet.id}/edit`,
              dataWritten
                ? "Дані записано, але форматування таблиці завершилося помилкою."
                : "Таблицю створено, але запис даних завершився помилкою."
            );
          }
          alert(`Не вдалося експортувати дані в Google Sheets: ${error.message}`);
        }
      },
    });
    tokenClient.requestAccessToken({ prompt: "" });
  } catch (error) {
    exportButton.disabled = false;
    exportButton.textContent = originalButtonText;
    alert(`Не вдалося підключитися до Google: ${error.message}`);
  }
}

const button = document.getElementsByClassName("exportMarkToExcel")[0];
if (button) button.onclick = () => showExportModal("excel");

if (!window.XLSX) {
  const script = document.createElement("script");
  script.src =
    "https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js";
  script.onload = () => console.log("XLSX бібліотека завантажена");
  document.head.appendChild(script);
}

const buttonAll = document.getElementsByClassName("exportMarkToExcel")[1];
if (buttonAll) buttonAll.onclick = allToExcell;

const googleSheetsButton = document.querySelector(".exportMarkToGSheet");
if (googleSheetsButton) {
  googleSheetsButton.onclick = () => showExportModal("sheets");
}

//Всі дані з веб-сторінки в ексель
function allToExcell() {
  const data = [
    [
      "ПІБ",
      "Група",
      "Підгрупа",
      "Тест",
      "Варіант",
      "Дата",
      "Відповіді",
      "НМТ",
      "Оцінка",
    ],
  ];

  document.querySelectorAll(".user-results__item").forEach((item) => {
    const nameClassText =
      item.querySelector(".result-item__name")?.textContent.trim() || "";
    const nameMatch = nameClassText.match(/^(.+?)\s+(\S+)\s+(\d+)$/);
    const name = nameMatch ? nameMatch[1] : "";
    const group = nameMatch ? nameMatch[2] : "";
    const subgroup = nameMatch ? nameMatch[3] : "";
    //console.log(name, group, subgroup);

    const testLinkElement = item.querySelector(".result-item__test-name a");
    const testVariant = testLinkElement
      ? testLinkElement.textContent.trim()
      : "";
    const test =
      item
        .querySelector(".result-item__title")
        ?.childNodes[0].textContent.trim() || "";
    const subject = test;
    const variant = testVariant;
    console.log(subject);
    console.log(variant);

    const dateText =
      item.querySelector(".result-item__date")?.textContent.trim() || "";
    const dateMatch = dateText.match(/Дата:\s*([\d.]+)/);
    const date = dateMatch ? dateMatch[1] : "";
    //console.log(date);

    const result =
      item.querySelector(".result-item__score")?.textContent.trim(":") || "";

    const answersMatch = result
      .replace(/\s+/g, " ")
      .match(/Відповіді:\s*([\d\sз]+)/);
    const answers = answersMatch ? answersMatch[1].trim() : "";
    //console.log(answersMatch);

    const nmtMatch = result.match(/НМТ:\s*([\d]+)/);
    const nmt = nmtMatch ? nmtMatch[1] : "";
    //console.log(nmt);

    const scoreMatch = result.match(/Оцінка:\s*([\d]+)/);
    const score = scoreMatch ? scoreMatch[1] : "";
    //console.log(score);

    const answersText = answers ? answers[1].trim() : "";

    data.push([
      name,
      group,
      subgroup,
      subject,
      variant,
      date,
      answers,
      nmt,
      score,
    ]);
  });

  const ws = XLSX.utils.aoa_to_sheet(data);
  const wb = XLSX.utils.book_new();

  const columnWidths = [
    { wpx: 220 },
    { wpx: 70 },
    { wpx: 70 },
    { wpx: 130 },
    { wpx: 60 },
    { wpx: 70 },
    { wpx: 70 },
    { wpx: 70 },
    { wpx: 70 },
      ];
      ws['!cols'] = columnWidths;
      
      ws['!autofilter'] = { ref: 'A1:I1' };
  
      // Apply styles
      const range = XLSX.utils.decode_range(ws['!ref']);
      for (let R = range.s.r; R <= range.e.r; ++R) {
          for (let C = range.s.c; C <= range.e.c; ++C) {
              const cell_address = { c: C, r: R };
              const cell_ref = XLSX.utils.encode_cell(cell_address);
              if (!ws[cell_ref]) continue;
  
              if (!ws[cell_ref].s) ws[cell_ref].s = {};
              ws[cell_ref].s.font = { sz: 14 };
              ws[cell_ref].s.border = {
                  top: { style: "thin", color: { auto: 1 } },
                  right: { style: "thin", color: { auto: 1 } },
                  bottom: { style: "thin", color: { auto: 1 } },
                  left: { style: "thin", color: { auto: 1 } }
              };
          }
      }

      XLSX.utils.book_append_sheet(wb, ws, "Всі дані");
      
      const filterParams = adminPage.getFilrationParams();
      const date = filterParams.date;
      let filename = "all_results.xlsx";
      if (date) {
          const d = new Date(date);
          const year = d.getFullYear();
          const month = String(d.getMonth() + 1).padStart(2, '0');
          const day = String(d.getDate()).padStart(2, '0');
          filename = `all_results_${year}-${month}-${day}.xlsx`;
      }
      XLSX.writeFile(wb, filename);
}
