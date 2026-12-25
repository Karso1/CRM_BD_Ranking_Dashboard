#!/bin/zsh
set -u
script_dir=${0:A:h}
python3 "$script_dir/lifecycle.py" --review --latest --match-installed-transactions --format text "$@"
result=$?
if (umask 077; python3 "$script_dir/staging_crm.py"); then
  print "真实名单仅保存在本机，测试站需另行更新同批汇总和演示数据。"
  if [[ -t 0 ]]; then
    open "$script_dir/.local/UPW用户分群"
  fi
else
  print "本机用户分群未更新，请核对连续60天交易及上方错误。旧文件仅供历史复盘。"
  result=1
fi
if python3 "$script_dir/activity_review.py"; then
  print "已生成最近 30 天消费活跃度报告。"
  if [[ -t 0 ]]; then
    open "$script_dir/.local/UPW消费活跃度.html"
  fi
else
  print "消费活跃度未刷新，请检查最近 30 天交易清单。"
fi
if [[ -t 0 ]]; then
  if [[ $result -eq 0 ]]; then
    print "本地 CRM 批次校验完成。"
    open "$script_dir/.local/UPW新客复盘.html"
  else
    print "本地 CRM 批次未完成，请查看上方错误。"
  fi
  read -r '?按 Enter 关闭窗口…'
fi
exit $result
