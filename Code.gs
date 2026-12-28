// =========================================================================
// Google Apps Script Backend - ระบบจองเยี่ยมญาติใกล้ชิด (รอบปีใหม่ พ.ศ. 2570)
// ทัณฑสถานวัยหนุ่มกลาง
// =========================================================================

// กำหนดโฟลเดอร์ปลายทางและไฟล์สเปรดชีต (ฐานข้อมูลจองเยี่ยมญาติใกล้ชิด (ใหม่))
var DRIVE_FOLDER_ID = "1Wc3rSGmYgX_2A9g7TDhVAUOIt4dXNsMK";
var ROUND_SUBFOLDER_NAME = "เยี่ยมใกล้ชิด_ปีใหม่_2570"; // แยกโฟลเดอร์รอบปีใหม่ 2570 อัตโนมัติ ไม่ปนกับรอบเก่า
var SHEET_ID = "1i656vGf7q1ioLa3yF2Mw2JrBKwG9Z00F_pNUyrDsPws";

// แปลงแดนและข้อความรอบเข้าเยี่ยมเป็นรหัส Slot (รอบปีใหม่ พ.ศ. 2570)
function getSlotCode(zone, slotText) {
  var z = String(zone || "").trim();
  var text = String(slotText || "").trim();

  // ตารางรอบปีใหม่ 2570 (ตามประกาศอย่างเป็นทางการ):
  // 27 ม.ค. 70: เช้า แดน 1 (zone1_am), บ่าย แดน 2 (zone2_pm)
  // 28 ม.ค. 70: เช้า แดน 4 (zone4_am), บ่าย แดน 5,6,7,8 (zone5_pm, zone6_pm, zone7_pm, zone8_pm)
  // 29 ม.ค. 70: เช้า แดน 3 (zone3_am)
  if (z === "1") return "zone1_am";
  if (z === "2") return "zone2_pm";
  if (z === "3") return "zone3_am";
  if (z === "4") return "zone4_am";
  if (z === "5") return "zone5_pm";
  if (z === "6") return "zone6_pm";
  if (z === "7") return "zone7_pm";
  if (z === "8") return "zone8_pm";

  // Fallback กรณีไม่ระบุแดน ให้ดูจากข้อความรอบเช้า/บ่าย
  if (text.indexOf("บ่าย") > -1) return "zone" + z + "_pm";
  return "zone" + z + "_am";
}

// ดึงหรือสร้างโฟลเดอร์ย่อยประจำรอบปีใหม่ 2570
function getRoundParentFolder() {
  var rootFolder = DriveApp.getFolderById(DRIVE_FOLDER_ID);
  var folders = rootFolder.getFoldersByName(ROUND_SUBFOLDER_NAME);
  if (folders.hasNext()) {
    return folders.next();
  }
  return rootFolder.createFolder(ROUND_SUBFOLDER_NAME);
}

// 1. ค้นหาข้อมูลผู้ต้องขัง / เช็คสถานะ / ดึงข้อมูลแอดมิน (READ / SEARCH)
function doGet(e) {
  try {
    var ss = SpreadsheetApp.openById(SHEET_ID);

    // ค้นหาผู้ต้องขังรายบุคคล (สำหรับตรวจสอบสิทธิ์ลงจองคิว)
    if (e.parameter && e.parameter.action === "search_inmate") {
      var searchKey = String(e.parameter.key || "").trim().replace(/\s+/g, "");
      if (!searchKey || searchKey === "" || searchKey === "-" || searchKey === "undefined" || searchKey === "null") {
        return ContentService.createTextOutput(JSON.stringify({
          status: "success",
          found: false
        })).setMimeType(ContentService.MimeType.JSON);
      }

      var inmateSheet = ss.getSheetByName("รายชื่อผู้ต้องขัง");
      if (!inmateSheet) {
        return ContentService.createTextOutput(JSON.stringify({
          status: "error",
          message: "ไม่พบแผ่นงานชื่อ 'รายชื่อผู้ต้องขัง' ใน Google Sheets"
        })).setMimeType(ContentService.MimeType.JSON);
      }

      var inmateData = inmateSheet.getDataRange().getDisplayValues();
      for (var i = 1; i < inmateData.length; i++) {
        var inmateCode = String(inmateData[i][0]).trim().replace(/\s+/g, "");
        var citizenId = String(inmateData[i][2]).trim().replace(/\s+/g, "");

        var isCodeMatch = (inmateCode !== "" && inmateCode !== "-" && inmateCode === searchKey);
        var isCidMatch = (citizenId !== "" && citizenId !== "-" && citizenId === searchKey);

        if (isCodeMatch || isCidMatch) {
          var fullName = String(inmateData[i][1]).trim();
          var nameParts = fullName.split(/\s+/);
          var firstName = nameParts[0] || "";
          var lastName = nameParts.slice(1).join(" ") || "";

          return ContentService.createTextOutput(JSON.stringify({
            status: "success",
            found: true,
            data: {
              inmateCode: String(inmateData[i][0]).trim(),
              citizenId: String(inmateData[i][2]).trim(),
              name: firstName,
              surname: lastName,
              grade: String(inmateData[i][6]).trim() || "ชั้นกลาง",
              zone: String(inmateData[i][8]).trim() || "",
              disciplinedDetails: inmateData[i][9] ? String(inmateData[i][9]).trim() : ""
            }
          })).setMimeType(ContentService.MimeType.JSON);
        }
      }

      return ContentService.createTextOutput(JSON.stringify({
        status: "success",
        found: false
      })).setMimeType(ContentService.MimeType.JSON);
    }

    // ค้นหาสถานะการจองคิวรายบุคคลสำหรับญาติสืบค้น
    if (e.parameter && e.parameter.action === "check_booking") {
      var rawKey = String(e.parameter.key || "").trim();
      var searchKey = rawKey.replace(/\s+/g, "");
      if (!searchKey || searchKey === "" || searchKey === "-" || searchKey === "undefined" || searchKey === "null") {
        return ContentService.createTextOutput(JSON.stringify({
          status: "success",
          found: false
        })).setMimeType(ContentService.MimeType.JSON);
      }

      var targetId = searchKey;
      var targetName = "";
      var inmateCodeFromSheet = "";

      // 1. ค้นหาในแผ่นงาน "รายชื่อผู้ต้องขัง"
      var inmateSheet = ss.getSheetByName("รายชื่อผู้ต้องขัง");
      if (inmateSheet) {
        var inmateData = inmateSheet.getDataRange().getDisplayValues();
        for (var i = 1; i < inmateData.length; i++) {
          var code = String(inmateData[i][0]).trim().replace(/\s+/g, "");
          var name = String(inmateData[i][1]).trim();
          var cid = String(inmateData[i][2]).trim().replace(/\s+/g, "");

          var isCodeMatch = (code !== "" && code !== "-" && code === searchKey);
          var isCidMatch = (cid !== "" && cid !== "-" && cid === searchKey);
          var isNameMatch = (name !== "" && (name.replace(/\s+/g, "").indexOf(searchKey) > -1 || searchKey.indexOf(name.replace(/\s+/g, "")) > -1));

          if (isCodeMatch || isCidMatch || isNameMatch) {
            targetId = (cid !== "" && cid !== "-") ? cid : code;
            targetName = name;
            inmateCodeFromSheet = code;
            break;
          }
        }
      }

      // 2. ค้นหาในแผ่นงานประวัติการจอง (Sheet 0)
      var sheet = ss.getSheets()[0];
      var data = sheet.getDataRange().getDisplayValues();

      for (var i = data.length - 1; i >= 1; i--) {
        var rowInmateId = String(data[i][1]).trim().replace(/\s+/g, "");
        var rowInmateName = String(data[i][2]).trim();
        var cleanRowName = rowInmateName.replace(/\s+/g, "").toLowerCase();

        var isMatch = false;

        if (rowInmateId !== "" && rowInmateId !== "-") {
          if (rowInmateId === targetId || rowInmateId === searchKey || rowInmateId === inmateCodeFromSheet) {
            isMatch = true;
          }
        }

        if (!isMatch) {
          if (targetName !== "") {
            var cleanTargetName = targetName.replace(/\s+/g, "").toLowerCase();
            if (cleanRowName.indexOf(cleanTargetName) > -1 || cleanTargetName.indexOf(cleanRowName) > -1) {
              isMatch = true;
            }
          }
          if (searchKey !== "" && searchKey.length > 2) {
            var cleanSearchKey = searchKey.toLowerCase();
            if (cleanRowName.indexOf(cleanSearchKey) > -1) {
              isMatch = true;
            }
          }
        }

        if (isMatch) {
          var totalQueues = data.length - 1;
          var queueNumber = i;
          var reviewedCount = 0;
          var queuesAhead = 0;
          for (var q = 1; q < data.length; q++) {
            var qSt = String(data[q][7] || "").trim().toLowerCase();
            var isDone = (qSt === "approved" || qSt === "rejected" || qSt.indexOf("อนุมัติ") > -1 || qSt.indexOf("ปฏิเสธ") > -1);
            if (isDone) {
              reviewedCount++;
            } else if (q < i) {
              queuesAhead++;
            }
          }
          return ContentService.createTextOutput(JSON.stringify({
            status: "success",
            found: true,
            data: {
              dateBooked: data[i][0],
              inmateId: data[i][1],
              inmateName: String(data[i][2]),
              zone: data[i][3],
              slotText: data[i][4],
              driveFolderUrl: data[i][6],
              status: data[i][7],
              remarks: data[i][9] || "",
              visitorsJson: data[i][8] || "",
              queueNumber: queueNumber,
              totalQueues: totalQueues,
              reviewedCount: reviewedCount,
              queuesAhead: queuesAhead
            }
          })).setMimeType(ContentService.MimeType.JSON);
        }
      }

      return ContentService.createTextOutput(JSON.stringify({
        status: "success",
        found: false
      })).setMimeType(ContentService.MimeType.JSON);
    }

    // ตรวจสอบรหัสผ่านของแอดมินเจ้าหน้าที่
    if (e.parameter && e.parameter.action === "verify_password") {
      var pass = e.parameter.password;
      var correctPass = "wainoom1234";
      return ContentService.createTextOutput(JSON.stringify({
        status: "success",
        authorized: (pass === correctPass)
      })).setMimeType(ContentService.MimeType.JSON);
    }

    // ดึงประวัติการจองทั้งหมดสำหรับ Admin
    var sheet = ss.getSheets()[0];
    var lastRow = sheet.getLastRow();
    var bookings = [];

    if (lastRow >= 2) {
      var range = sheet.getRange(2, 1, lastRow - 1, 10);
      var data = range.getValues();

      for (var i = 0; i < data.length; i++) {
        var row = data[i];
        bookings.push({
          dateBooked: row[0],
          inmateId: row[1],
          inmateName: String(row[2]),
          inmateTitle: "",
          inmateSurname: "",
          zone: row[3],
          slotText: row[4],
          visitors: row[8] || row[5],
          driveFolderUrl: row[6],
          status: row[7],
          remarks: row[9] || "",
          slot: getSlotCode(row[3], row[4])
        });
      }
    }

    bookings.reverse();
    return ContentService.createTextOutput(JSON.stringify({
      status: "success",
      data: bookings
    })).setMimeType(ContentService.MimeType.JSON);

  } catch (error) {
    return ContentService.createTextOutput(JSON.stringify({
      status: "error",
      message: error.toString()
    })).setMimeType(ContentService.MimeType.JSON);
  }
}

// 2. รับข้อมูลลงทะเบียน / อัปเดตสถานะ (CREATE / UPDATE)
// ปรับปรุงรองรับผู้ใช้งานพร้อมกันจำนวนมาก: แยกการอัปโหลดไฟล์ Drive ออกนอก Lock เพื่อไม่ให้คิวค้าง
function doPost(e) {
  var lock = LockService.getScriptLock();
  var lockAcquired = false;

  try {
    var data = JSON.parse(e.postData.contents);

    // 2.0 อัปโหลดไฟล์เอกสารเดี่ยวแบบขนาน (ไม่ต้องถือ Lock — เร็วกว่าเดิม 3-4 เท่า!)
    if (data.action === "upload_file") {
      var targetFolder = DriveApp.getFolderById(String(data.folderId || "").trim());
      saveFileToDrive(targetFolder, String(data.fileName || "document.jpg"), data.base64Data);
      return ContentService.createTextOutput(JSON.stringify({
        status: "success",
        fileName: data.fileName
      })).setMimeType(ContentService.MimeType.JSON);
    }

    var sheet = SpreadsheetApp.openById(SHEET_ID).getSheets()[0];

    // 2.1 อัปเดตสถานะคิวจอง (แอดมินอนุมัติ/ปฏิเสธ/ตัดสิทธิ์ญาติบางท่าน)
    if (data.action === "update_status") {
      lockAcquired = lock.tryLock(25000);
      if (!lockAcquired) {
        return ContentService.createTextOutput(JSON.stringify({
          status: "error",
          message: "ระบบกำลังบันทึกข้อมูลอื่นอยู่ กรุณากดบันทึกใหม่อีกครั้งใน 3 วินาทีครับ"
        })).setMimeType(ContentService.MimeType.JSON);
      }

      var rows = sheet.getDataRange().getValues();
      var targetKey = String(data.inmateId || "").trim();
      var targetCode = String(data.inmateCode || "").trim();
      var targetName = String(data.inmateName || "").trim();

      for (var i = 1; i < rows.length; i++) {
        var rowId = String(rows[i][1]).trim();
        var rowName = String(rows[i][2]).trim();
        var isMatch = false;

        if (rowId !== "" && rowId !== "-") {
          if (rowId === targetKey || (targetCode !== "" && rowId === targetCode)) {
            isMatch = true;
          }
        }

        if (!isMatch && targetName !== "") {
          if (rowName === targetName) {
            isMatch = true;
          }
        }

        if (isMatch) {
          sheet.getRange(i + 1, 8).setValue(data.status);
          if (data.remarks !== undefined) sheet.getRange(i + 1, 10).setValue(data.remarks);
          if (data.visitorsJson !== undefined) sheet.getRange(i + 1, 9).setValue(data.visitorsJson);
          if (data.visitorsText !== undefined) sheet.getRange(i + 1, 6).setValue(data.visitorsText);
          SpreadsheetApp.flush();
          return ContentService.createTextOutput(JSON.stringify({
            status: "success",
            message: "อัปเดตสถานะคิวสำเร็จ"
          })).setMimeType(ContentService.MimeType.JSON);
        }
      }
      return ContentService.createTextOutput(JSON.stringify({
        status: "error",
        message: "ไม่พบข้อมูลเลขประจำตัวผู้ต้องขังในระบบ"
      })).setMimeType(ContentService.MimeType.JSON);
    }

    // 2.2 จองใหม่ หรือยื่นเอกสารแก้ไข (Resubmit)
    var inmateCid = String(data.inmateId || "").trim();
    var inmateCode = String(data.inmateCode || "").trim();
    var inmateFullName = String(data.inmateFullName || "").trim();

    // ตรวจสอบเบื้องต้นก่อนอัปโหลดไฟล์ (ไม่ต้องถือ Lock)
    var preRows = sheet.getDataRange().getDisplayValues();
    var preExistingRow = -1;
    var existingFolderUrl = "";

    for (var i = 1; i < preRows.length; i++) {
      var rId = String(preRows[i][1]).trim();
      var rName = String(preRows[i][2]).trim();
      var matched = false;
      if (rId !== "" && rId !== "-" && (rId === inmateCid || (inmateCode !== "" && rId === inmateCode))) matched = true;
      if (!matched && inmateFullName !== "" && rName !== "") {
        var cRow = rName.replace(/\s+/g, "").toLowerCase();
        var cTgt = inmateFullName.replace(/\s+/g, "").toLowerCase();
        if (cRow !== "" && cRow === cTgt) matched = true;
      }
      if (matched) {
        var rStatus = String(preRows[i][7] || "").trim().toLowerCase();
        if (rStatus !== "rejected" && rStatus.indexOf("ปฏิเสธ") === -1) {
          return ContentService.createTextOutput(JSON.stringify({
            status: "error",
            message: "ผู้ต้องขัง " + preRows[i][2] + " ได้รับการลงทะเบียนจองสิทธิ์เข้าเยี่ยมไปแล้วในระบบ (จำกัด 1 สิทธิ์ต่อผู้ต้องขัง 1 ท่าน) ไม่สามารถจองคิวซ้ำซ้อนได้ครับ"
          })).setMimeType(ContentService.MimeType.JSON);
        } else {
          preExistingRow = i + 1;
          existingFolderUrl = String(preRows[i][6]).trim();
          break;
        }
      }
    }

    // อัปโหลดไฟล์ลง Google Drive โดยไม่ต้องถือ Lock (ทำให้หลายคนอัปโหลดพร้อมกันได้ ไม่ติดคอขวด!)
    var parentFolder = getRoundParentFolder();
    var inmateFolder;
    var folderUrl = "";

    if (preExistingRow > 0 && existingFolderUrl) {
      var folderId = existingFolderUrl.split("/").pop();
      try {
        inmateFolder = DriveApp.getFolderById(folderId);
        folderUrl = existingFolderUrl;
      } catch (err) {}
    }

    if (!inmateFolder) {
      var folderName = String(data.inmateFullName).replace(/\s+/g, "_") + "_แดน_" + data.zone;
      var existingFolders = parentFolder.getFoldersByName(folderName);
      if (existingFolders.hasNext()) {
        inmateFolder = existingFolders.next();
      } else {
        inmateFolder = parentFolder.createFolder(folderName);
      }
      folderUrl = inmateFolder.getUrl();
    }

    if (data.inmateDocBase64) {
      saveFileToDrive(inmateFolder, data.inmateDocName || (inmateCid + "_เอกสารผู้ต้องขัง.jpg"), data.inmateDocBase64);
    }

    if (data.visitors && data.visitors.length > 0) {
      data.visitors.forEach(function(visitor, idx) {
        if (visitor.idCardBase64) saveFileToDrive(inmateFolder, "ญาติ_" + (idx + 1) + "_บัตรประชาชน_" + visitor.cid, visitor.idCardBase64);
        if (visitor.relationBase64) saveFileToDrive(inmateFolder, "ญาติ_" + (idx + 1) + "_ทะเบียนบ้าน_" + visitor.cid, visitor.relationBase64);
        if (visitor.extraBase64) saveFileToDrive(inmateFolder, "ญาติ_" + (idx + 1) + "_ทะเบียนสมรส_" + visitor.cid, visitor.extraBase64);
        if (visitor.extra2Base64) saveFileToDrive(inmateFolder, "ญาติ_" + (idx + 1) + "_หนังสือรับรอง_" + visitor.cid, visitor.extra2Base64);
        if (visitor.nameChangeBase64) saveFileToDrive(inmateFolder, "ญาติ_" + (idx + 1) + "_ใบเปลี่ยนชื่อ_" + visitor.cid, visitor.nameChangeBase64);
        if (visitor.surnameChangeBase64) saveFileToDrive(inmateFolder, "ญาติ_" + (idx + 1) + "_ใบเปลี่ยนนามสกุล_" + visitor.cid, visitor.surnameChangeBase64);
      });
    }

    var visitorsText = "";
    if (data.visitors && data.visitors.length > 0) {
      visitorsText = data.visitors.map(function(visitor, idx) {
        return (idx + 1) + ". " + visitor.title + visitor.name + " " + visitor.surname + " (" + visitor.relation + ") โทร: " + visitor.tel;
      }).join("\n");
    }

    var cleanVisitorsJson = "";
    if (data.visitors && data.visitors.length > 0) {
      var cleanVisitors = data.visitors.map(function(v) {
        return { relation: v.relation, title: v.title, name: v.name, surname: v.surname, cid: v.cid, tel: v.tel };
      });
      cleanVisitorsJson = JSON.stringify(cleanVisitors);
    }

    // ถือ Lock เฉพาะตอนเขียนลง Google Sheets (ใช้เวลาไม่ถึง 0.5 วินาที!)
    lockAcquired = lock.tryLock(25000);
    if (!lockAcquired) {
      return ContentService.createTextOutput(JSON.stringify({
        status: "error",
        message: "ขณะนี้มีผู้ลงทะเบียนพร้อมกันจำนวนมาก กรุณากดปุ่ม 'ยืนยันการส่งข้อมูล' ซ้ำอีกครั้งครับ"
      })).setMimeType(ContentService.MimeType.JSON);
    }

    var rows = sheet.getDataRange().getDisplayValues();
    var existingRowIndex = -1;
    for (var i = 1; i < rows.length; i++) {
      var rowInmateId = String(rows[i][1]).trim();
      var rowInmateName = String(rows[i][2]).trim();
      var isMatch = false;
      if (rowInmateId !== "" && rowInmateId !== "-" && (rowInmateId === inmateCid || (inmateCode !== "" && rowInmateId === inmateCode))) isMatch = true;
      if (!isMatch && inmateFullName !== "" && rowInmateName !== "") {
        var cleanRowName = rowInmateName.replace(/\s+/g, "").toLowerCase();
        var cleanTargetName = inmateFullName.replace(/\s+/g, "").toLowerCase();
        if (cleanRowName !== "" && cleanRowName === cleanTargetName) isMatch = true;
      }
      if (isMatch) {
        var rowStatus = String(rows[i][7] || "").trim().toLowerCase();
        if (rowStatus !== "rejected" && rowStatus.indexOf("ปฏิเสธ") === -1) {
          return ContentService.createTextOutput(JSON.stringify({
            status: "error",
            message: "ผู้ต้องขัง " + rows[i][2] + " ได้รับการลงทะเบียนจองสิทธิ์เข้าเยี่ยมไปแล้วในระบบ ไม่สามารถจองซ้ำได้ครับ"
          })).setMimeType(ContentService.MimeType.JSON);
        } else {
          existingRowIndex = i + 1;
          break;
        }
      }
    }

    if (existingRowIndex > 0) {
      sheet.getRange(existingRowIndex, 1).setValue(new Date());
      sheet.getRange(existingRowIndex, 3).setValue(data.inmateFullName);
      sheet.getRange(existingRowIndex, 4).setValue(data.zone);
      sheet.getRange(existingRowIndex, 5).setValue(data.slotText);
      sheet.getRange(existingRowIndex, 6).setValue(visitorsText);
      sheet.getRange(existingRowIndex, 7).setValue(folderUrl);
      sheet.getRange(existingRowIndex, 8).setValue("pending");
      sheet.getRange(existingRowIndex, 9).setValue(cleanVisitorsJson);
      sheet.getRange(existingRowIndex, 10).setValue("🔄 ญาติยื่นเอกสารแก้ไขกลับมาแล้ว");
    } else {
      sheet.appendRow([
        new Date(),
        inmateCid,
        data.inmateFullName,
        data.zone,
        data.slotText,
        visitorsText,
        folderUrl,
        "pending",
        cleanVisitorsJson,
        ""
      ]);
    }

    SpreadsheetApp.flush();

    return ContentService.createTextOutput(JSON.stringify({
      status: "success",
      driveLink: folderUrl,
      folderId: inmateFolder.getId(),
      message: "ลงทะเบียนจองสิทธิ์สำเร็จ"
    })).setMimeType(ContentService.MimeType.JSON);

  } catch (error) {
    return ContentService.createTextOutput(JSON.stringify({
      status: "error",
      message: error.toString()
    })).setMimeType(ContentService.MimeType.JSON);
  } finally {
    if (lockAcquired) lock.releaseLock();
  }
}

// ฟังก์ชันแปลงและบันทึกไฟล์ภาพแบบไม่ย่อขนาด (ลบรูปซ้ำเดิมออกอัตโนมัติ)
function saveFileToDrive(folder, fileName, base64Data) {
  if (!base64Data) return;
  var existingFiles = folder.getFilesByName(fileName);
  while (existingFiles.hasNext()) {
    existingFiles.next().setTrashed(true);
  }
  var rawData = base64Data.indexOf(",") > -1 ? base64Data.split(",")[1] : base64Data;
  var decodedData = Utilities.base64Decode(rawData);
  var blob = Utilities.newBlob(decodedData, "image/jpeg", fileName);
  folder.createFile(blob);
}
